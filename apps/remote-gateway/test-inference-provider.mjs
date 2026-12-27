// Runs the VS Code transport against the real Go gateway and model-host connector.
// Usage: node --experimental-strip-types test-inference-provider.mjs /path/to/gateway
import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { createHash, randomBytes } from "node:crypto"
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises"
import { createServer } from "node:http"
import { Socket, createConnection } from "node:net"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { createRelayInferenceFetch, normalizeRelayKey } from "../vscode/src/sdk/relay-inference.ts"

const binary = resolve(process.argv[2])
const dir = await mkdtemp(join(tmpdir(), "rimeforge-tunnel-"))
const children = []
const secret = () => randomBytes(32).toString("hex")
const digest = (s) => createHash("sha256").update(s).digest("hex")
const id = randomBytes(8).toString("hex"), hostToken = secret(), clientToken = secret(), e2e = secret()
const relayHome = join(dir, "relay"), hostHome = join(dir, "host")
const gatewayDir = join(relayHome, ".rimeforge", "remote")
const hostDir = join(hostHome, ".rimeforge", "remote", "inference-host")
await mkdir(gatewayDir, { recursive: true })
await mkdir(hostDir, { recursive: true })
await writeFile(join(gatewayDir, "gateway-registry.json"), JSON.stringify({ Accounts: {
	[id]: { ID: id, Name: "integration", Kind: "tunnel", HostHash: digest(hostToken), ClientHash: digest(clientToken), Enabled: true }
}}))
function launch(home, args) {
	const child = spawn(binary, args, { env: { ...process.env, HOME: home }, stdio: ["ignore", "pipe", "pipe"] })
	children.push(child)
	let output = ""
	child.stdout.on("data", (chunk) => output += chunk)
	child.stderr.on("data", (chunk) => output += chunk)
	return () => output
}
async function eventually(fn) {
	for (let i = 0; i < 100; i++) {
		try { const result = await fn(); if (result) return result } catch {}
		await sleep(100)
	}
	throw Error("Fixture did not become ready")
}
let requests = 0
const originalConnect = Socket.prototype.connect
const model = createServer(async (req, res) => {
	try {
		assert.equal(req.headers.authorization, "Bearer model-only")
		assert.equal(req.headers["content-encoding"], undefined)
		if (req.url === "/v1/models") {
			res.setHeader("Content-Type", "application/json")
			res.end(JSON.stringify({ data: [{ id: "private-model" }] }))
			return
		}
		assert.equal(req.url, "/v1/chat/completions")
		let body = ""
		for await (const chunk of req) body += chunk
		const data = JSON.parse(body)
		assert.equal(data.messages[0].content, "remote code ".repeat(10000))
		requests++
		res.writeHead(200, { "Content-Type": "text/event-stream" })
		res.write('data: {"choices":[{"delta":{"reasoning_content":"think"}}]}\n\n')
		await sleep(30)
		res.end('data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"name":"read_file","arguments":"{}"}}]}}]}\n\ndata: [DONE]\n\n')
	} catch (err) { console.error(err); res.destroy() }
})
await new Promise((r) => model.listen(0, "127.0.0.1", r))
try {
	const logs = launch(relayHome, ["--listen", "127.0.0.1:0", "--discover-public-ip=false"])
	const ready = await eventually(() => /listening on (127\.0\.0\.1:\d+).*?fingerprint: ([a-f0-9]{64})/s.exec(logs()))
	const relay = "https://" + ready[1], relayPin = ready[2]
	// Enforce client-side egress isolation at the socket boundary. The model host
	// and relay are separate processes, so the client cannot dial the model port.
	const allowedPort = Number(new URL(relay).port)
	Socket.prototype.connect = function (...args) {
		const first = Array.isArray(args[0]) ? args[0][0] : args[0]
		const port = typeof first === "object" ? Number(first.port) : Number(first)
		if (port !== allowedPort) throw Error("Client isolation: only the relay port is reachable")
		return originalConnect.apply(this, args)
	}
	assert.throws(() => createConnection({ host: "127.0.0.1", port: model.address().port }), /Client isolation/)
	const hostConfig = join(dir, "host.json")
	await writeFile(hostConfig, JSON.stringify({ Relay: relay, RelayFingerprint: relayPin, Account: id, Token: hostToken,
		EndToEndKey: e2e, Target: "http://127.0.0.1:" + model.address().port, ModelAPIKey: "model-only", ClientToken: clientToken, Slots: 3 }))
	launch(hostHome, ["--tunnel-host", hostConfig])
	const hostPin = await eventually(async () => (await readFile(join(hostDir, "fingerprint.txt"), "utf8")).trim())
	const base = "https://rimeforge-relay.invalid/" + encodeURIComponent(relay) + "/v1"
	const pairing = { Account: id, Token: clientToken, EndToEndKey: e2e, RelayFingerprint: relayPin, HostFingerprint: hostPin }
	const key = normalizeRelayKey(base, await eventually(async () => (await readFile(join(hostDir, "client-access-key.txt"), "utf8")).trim()))
	const client = createRelayInferenceFetch(base, key)
	const models = await eventually(async () => {
		const response = await client(base + "/models", { signal: AbortSignal.timeout(3000) })
		return response.ok && await response.json()
	})
	assert.deepEqual(models, { data: [{ id: "private-model" }] })
	await sleep(1200)
	const payload = JSON.stringify({ model: "private-model", stream: true, messages: [{ role: "user", content: "remote code ".repeat(10000) }] })
	const infer = async () => {
		const response = await client(base + "/chat/completions", { method: "POST", body: payload, signal: AbortSignal.timeout(5000) })
		assert.equal(response.status, 200)
		const reader = response.body.getReader()
		const first = await reader.read()
		assert.match(Buffer.from(first.value).toString(), /reasoning_content/)
		let remaining = ""
		for (;;) { const step = await reader.read(); if (step.done) break; remaining += Buffer.from(step.value).toString() }
		assert.match(remaining, /tool_calls/)
		assert.match(remaining, /\[DONE\]/)
	}
	await Promise.all([infer(), infer()])
	assert.equal(requests, 2)
	await sleep(1200)
	await assert.rejects(createRelayInferenceFetch(base, JSON.stringify({ ...pairing, HostFingerprint: "0".repeat(64) }))(base + "/models"), /fingerprint/)
	await assert.rejects(client(base + "/admin"), /not permitted/)
	await assert.rejects(createRelayInferenceFetch(base, JSON.stringify({ ...pairing, Token: hostToken }))(base + "/models"), /403/)
	await sleep(1200)
	const abort = new AbortController()
	const response = await client(base + "/chat/completions", { method: "POST", body: payload, signal: abort.signal })
	abort.abort()
	await assert.rejects(response.text())
	await sleep(1200)
	const again = await client(base + "/models")
	assert.equal(again.status, 200)
	await again.text()
	console.log("PASS: real Go relay / outbound host / VS Code transport: model discovery, gzip, concurrent SSE, reasoning, tools, auth, pinning, cancellation, reconnect")
    // Direct forwarding: the relay itself reaches the same model. No host connector
    // is running, and the client socket guard still permits only the relay port.
    for (const child of children) {
        const exited = new Promise((resolve) => child.once("exit", resolve))
        if (child.exitCode === null && child.signalCode === null) { child.kill(); await exited }
    }
    const directId = randomBytes(8).toString("hex")
    const directKey = "rf-forward1." + relayPin + "." + directId + "." + secret()
    await writeFile(join(gatewayDir, "gateway-registry.json"), JSON.stringify({Accounts:{
        [directId]:{ID:directId,Name:"direct",Kind:"forward",Enabled:true,ClientHash:digest(directKey),
            Target:"http://127.0.0.1:"+model.address().port+"/v1",ModelAPIKey:"model-only"}
    }}))
    const directLogs=launch(relayHome,["--listen",ready[1],"--discover-public-ip=false"])
    await eventually(()=>/listening on/.test(directLogs()))
    const direct=createRelayInferenceFetch(base,normalizeRelayKey(base,directKey))
    const discovered=await eventually(async()=>{const res=await direct(base+"/models");if(res.ok)return res;await res.text();return false})
    assert.equal(discovered.status,200)
    assert.deepEqual(await discovered.json(),{data:[{id:"private-model"}]})
    await Promise.all([1,2].map(async()=>{
        const response=await direct(base+"/chat/completions",{method:"POST",body:payload,signal:AbortSignal.timeout(5000)})
        assert.equal(response.status,200)
        const text=await response.text()
        assert.match(text,/reasoning_content/)
        assert.match(text,/tool_calls/)
        assert.match(text,/\[DONE\]/)
    }))
    const badKey=directKey.slice(0,-64)+secret()
    const denied=await createRelayInferenceFetch(base,badKey)(base+"/models")
    assert.equal(denied.status,403)
    await denied.text()
    await assert.rejects(createRelayInferenceFetch(base,directKey.replace(relayPin,"0".repeat(64)))(base+"/models"),/fingerprint/)
    const controller=new AbortController()
    const pending=await direct(base+"/chat/completions",{method:"POST",body:payload,signal:controller.signal})
    controller.abort()
    await assert.rejects(pending.text())
    assert.equal((await direct(base+"/models")).status,200)
    console.log("PASS: direct forwarding without connector, isolated client, gzip, concurrent SSE, discovery, auth, pinning and cancellation")

} finally {
	Socket.prototype.connect = originalConnect
	for (const child of children) child.kill()
	model.closeAllConnections()
	model.close()
	await rm(dir, { recursive: true, force: true })
}
