// Smoke test the extracted Windows package, not the build tree.
import { spawn, execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import net from "node:net"

const root = path.resolve(process.argv[2])
const node = path.join(root, "node.exe")
const cli = path.join(root, "cli.js")
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "rimeforge-standalone-"))
const workspace = path.join(scratch, "project")
fs.mkdirSync(workspace)
try {
	execFileSync(node, ["-e", "const db=new (require('better-sqlite3'))(':memory:');if(db.prepare('SELECT 42 AS n').get().n!==42)process.exit(1);db.close()"], { cwd: root, stdio: "inherit" })
	const help = execFileSync(node, [cli, "--help"], { cwd: workspace, encoding: "utf8", timeout: 20000 })
	if (!help.includes("--workspace")) throw new Error("CLI help did not start")
	const freePort = () => new Promise((resolve, reject) => {
		const server = net.createServer().once("error", reject).listen(0, "127.0.0.1", () => {
			const port = server.address().port
			server.close(() => resolve(port))
		})
	})
	const port = await freePort()
	let bridge = await freePort()
	while (bridge === port) bridge = await freePort()
	const child = spawn(node, [cli, "--workspace", workspace, "--config", path.join(scratch, "config"), "--port", String(port), "--host-bridge-port", String(bridge)], {
		cwd: workspace, stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, OTEL_TELEMETRY_ENABLED: "false" },
	})
	await new Promise((resolve, reject) => {
		let logs = "", sent = false, history = false
		const timer = setTimeout(() => { child.kill(); reject(new Error("CLI startup timed out:\n" + logs.slice(-10000))) }, 90000)
		const inspect = chunk => {
			logs += chunk.toString()
			if (!sent && logs.includes("yacf> ")) {
				sent = true
				child.stdin.write("/history\n")
			}
			if (sent && !history && (logs.match(/yacf> /g) || []).length >= 2) {
				history = true
				child.stdin.end("exit\n")
			}
		}
		child.stdout.on("data", inspect)
		child.stderr.on("data", inspect)
		child.on("error", error => { clearTimeout(timer); reject(error) })
		child.on("exit", code => {
			clearTimeout(timer)
			if (code !== 0 || !history || /\[getTaskHistory\]/.test(logs)) reject(new Error("CLI smoke failed:\n" + logs.slice(-10000)))
			else resolve()
		})
	})
	console.log("Windows standalone: native SQLite query, CLI startup, history RPC and exit passed.")
} finally {
	fs.rmSync(scratch, { recursive: true, force: true })
}
