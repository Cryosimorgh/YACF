// Headless CLI front-end for rimeforge-core.
//
// Single process, no webview / IDE: starts a local host bridge (see
// local-hostbridge.ts), boots the core (which serves ProtoBus on 26040), then
// drives tasks over ProtoBus and renders the partial-message stream to stdout.
//
// Run from apps/vscode after `bun run protos`:
//   bun src/standalone/cli.ts [--workspace <dir>] [--port <n>] [--host-bridge-port <n>] [--config <dir>]
// Then type a prompt and press Enter; /help lists commands, Ctrl-C cancels the
// running task, Ctrl-D / `exit` quits.
import * as fs from "fs"
import * as os from "os"
import * as grpc from "@grpc/grpc-js"
import * as protoLoader from "@grpc/proto-loader"
import * as health from "grpc-health-check"
import * as readline from "readline"
import * as path from "path"
import { TaskServiceClient } from "@generated/grpc-js/rimeforge/task"
import { UiServiceClient } from "@generated/grpc-js/rimeforge/ui"
import { HOSTBRIDGE_PORT, PROTOBUS_PORT } from "./ports"
import { startLocalHostBridge } from "./local-hostbridge"

const RIMEFORGE_ASK = { FOLLOWUP: 0, PLAN_MODE_RESPOND: 1, COMMAND: 2, COMMAND_OUTPUT: 3, COMPLETION_RESULT: 4, TOOL: 5, USE_MCP_SERVER: 11, ACT_MODE_RESPOND: 16 }
const RIMEFORGE_SAY = { TEXT: 4, REASONING: 5, COMMAND_SAY: 10, COMMAND_OUTPUT_SAY: 11, TOOL_SAY: 12, ERROR: 1, INFO: 26, COMPLETION_RESULT_SAY: 6 }

interface CliArgs {
	workspace: string
	port: number
	hostBridgePort: number
	config?: string
	help: boolean
}

function parseArgs(): CliArgs {
	const args: CliArgs = { workspace: process.cwd(), port: PROTOBUS_PORT, hostBridgePort: HOSTBRIDGE_PORT, help: false }
	const argv = process.argv.slice(2)
	for (let i = 0; i < argv.length; i++) {
		switch (argv[i]) {
			case "--workspace":
			case "-w":
				args.workspace = path.resolve(argv[++i])
				break
			case "--port":
			case "-p":
				args.port = Number.parseInt(argv[++i], 10)
				break
			case "--host-bridge-port":
				args.hostBridgePort = Number.parseInt(argv[++i], 10)
				break
			case "--config":
			case "-c":
				args.config = argv[++i]
				break
			case "--help":
			case "-h":
				args.help = true
				break
		}
	}
	return args
}

function showHelp(): void {
	console.log(`
yacf (headless CLI)

Usage: RimeForge.cmd [options]

Options:
  -w, --workspace <dir>      Workspace directory (default: current directory)
  -p, --port <port>          ProtoBus port (default: ${PROTOBUS_PORT})
  --host-bridge-port <port>  Host bridge port (default: ${HOSTBRIDGE_PORT})
  -c, --config <path>        Directory for RimeForge data storage (default: ~/.rimeforge)
  -h, --help                 Show this help message

Commands (at the yacf> prompt):
  <prompt>          Start a new task with this prompt
  /help             Show this help
  /history          List recent tasks
  /clear            Clear the current task
  /cancel           Cancel the running task
  exit              Quit (Ctrl-D also works)
`)
}

async function waitForProtoBus(address: string, timeoutMs = 60_000): Promise<void> {
	const healthDef = protoLoader.loadSync(health.protoPath)
	const healthPkg = grpc.loadPackageDefinition(healthDef) as unknown as any
	const Health = healthPkg.grpc.health.v1.Health
	const client = new Health(address, grpc.credentials.createInsecure(), { "grpc.enable_http_proxy": 0 })
	const deadline = Date.now() + timeoutMs
	try {
		while (Date.now() < deadline) {
			const ok = await new Promise<boolean>((resolve) =>
				client.check({ service: "" }, { deadline: Date.now() + 1000 }, (err: unknown, resp: any) => resolve(!err && resp?.status === 1)),
			)
			if (ok) return
			await new Promise((r) => setTimeout(r, 500))
		}
		throw new Error(`ProtoBus health check timed out at ${address}`)
	} finally {
		client.close()
	}
}

// Promisify a callback-style unary grpc-js call (keeps `this` bound, which the
// generated client methods require), e.g. callUnary(task, "cancelTask", {}).
function callUnary<T>(
	target: Record<string, any>,
	method: string,
	request: any,
): Promise<T> {
	return new Promise((resolve, reject) =>
		target[method](request, (err: Error | null, res: T) => (err ? reject(err) : resolve(res))),
	)
}

async function main(): Promise<void> {
	const args = parseArgs()
	if (![args.port, args.hostBridgePort].every(port => Number.isInteger(port) && port >= 1 && port <= 65535) || args.port === args.hostBridgePort) throw new Error("Choose two distinct valid TCP ports.")
	if (!fs.statSync(args.workspace).isDirectory()) throw new Error("Workspace must be a directory.")
	if (args.help) {
		showHelp()
		return
	}

	// 1. Local host bridge first: the core waits for it before starting.
	await startLocalHostBridge({
		address: `127.0.0.1:${args.hostBridgePort}`,
		workspace: args.workspace,
	})

	// 2. Boot the core in-process. Its main() waits for the host bridge above,
	//    then starts ProtoBus. It parses -p/-c itself, so forward them.
	// A packaged install already includes the extension resources and the vscode
	// shim. Do not create privileged Windows symlinks or modify the install.
	const packaged = fs.existsSync(path.join(__dirname, "extension", "package.json"))
	if (packaged) {
		process.env.INSTALL_DIR = __dirname
	} else {
		const appRoot = path.resolve(__dirname, "..")
		const stub = path.join(__dirname, "node_modules", "vscode")
		if (!fs.existsSync(stub)) {
			fs.mkdirSync(path.dirname(stub), { recursive: true })
			fs.cpSync(path.join(appRoot, "standalone", "runtime-files", "vscode"), stub, { recursive: true })
		}
		const installDir = fs.mkdtempSync(path.join(os.tmpdir(), "yacf-install-"))
		fs.symlinkSync(appRoot, path.join(installDir, "extension"), process.platform === "win32" ? "junction" : "dir")
		process.env.INSTALL_DIR = installDir
	}
	process.env.PROTOBUS_ADDRESS = `127.0.0.1:${args.port}`
	process.env.HOST_BRIDGE_ADDRESS = `127.0.0.1:${args.hostBridgePort}`
	if (args.config) process.env.RIMEFORGE_DIR = path.resolve(args.config)
	// Core parses these flags independently and changes cwd at startup.
	process.argv = [process.argv[0], process.argv[1], "--port", String(args.port), "--host-bridge-port", String(args.hostBridgePort)]
	await import("./rimeforge-core")

	// 3. Wait for ProtoBus, then drive tasks over it.
	const address = `127.0.0.1:${args.port}`
	await waitForProtoBus(address)
	const task = new TaskServiceClient(address, grpc.credentials.createInsecure(), { "grpc.enable_http_proxy": 0 })
	const ui = new UiServiceClient(address, grpc.credentials.createInsecure(), { "grpc.enable_http_proxy": 0 })

	let pendingAsk: { kind: "message" | "yesno" | "plan"; options?: string[] } | undefined
	const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: "yacf> " })

	const stream = ui.subscribeToPartialMessage({})
	stream.on("data", (msg: any) => {
		if (msg.partial && msg.type === 1 && msg.say === RIMEFORGE_SAY.TEXT && msg.text) {
			process.stdout.write(msg.text)
			return
		}
		if (msg.type === 1) {
			// SAY
			if (msg.say === RIMEFORGE_SAY.TEXT && msg.text) {
				if (!msg.partial) process.stdout.write("\n")
			} else if (msg.say === RIMEFORGE_SAY.REASONING) {
				console.log(`[reasoning] ${msg.text || ""}`)
			} else if (msg.say === RIMEFORGE_SAY.TOOL_SAY && msg.sayTool) {
				console.log(`[tool ${msg.sayTool.tool}] ${msg.sayTool.path || msg.sayTool.content || ""}`)
			} else if (msg.say === RIMEFORGE_SAY.COMMAND_SAY || msg.say === RIMEFORGE_SAY.COMMAND_OUTPUT_SAY) {
				console.log(`[command] ${msg.text || ""}`)
			} else if (msg.say === RIMEFORGE_SAY.ERROR || msg.say === RIMEFORGE_SAY.INFO) {
				console.log(`[${msg.say === RIMEFORGE_SAY.ERROR ? "error" : "info"}] ${msg.text || ""}`)
			}
			return
		}
		// ASK — only act on the final (non-partial) message.
		if (msg.partial) return
		if (msg.ask === RIMEFORGE_ASK.FOLLOWUP) {
			console.log(`\n? ${msg.text || ""}`)
			pendingAsk = { kind: "message" }
			rl.prompt()
		} else if ([RIMEFORGE_ASK.ACT_MODE_RESPOND, RIMEFORGE_ASK.COMMAND, RIMEFORGE_ASK.TOOL, RIMEFORGE_ASK.USE_MCP_SERVER].includes(msg.ask)) {
			console.log(`\n? ${msg.text || ""} (yes/no)`)
			pendingAsk = { kind: "yesno" }
			rl.prompt()
		} else if (msg.ask === RIMEFORGE_ASK.PLAN_MODE_RESPOND && msg.planModeResponse) {
			console.log(`\n? ${msg.planModeResponse.response || msg.text || ""}`)
			for (const [i, opt] of (msg.planModeResponse.options || []).entries()) console.log(`  ${i + 1}. ${opt}`)
			pendingAsk = { kind: "plan", options: msg.planModeResponse.options || [] }
			rl.prompt()
		} else if (msg.text) {
			console.log(`[ask ${msg.ask}] ${msg.text}`)
		}
	})
	stream.on("error", (err: Error) => console.error(`[stream] ${err.message}`))

	rl.on("SIGINT", async () => {
		await callUnary(task, "cancelTask", {}).catch(() => {})
		rl.prompt()
	})

	rl.on("line", async (line: string) => {
		const input = line.trim()
		if (pendingAsk) {
			const ask = pendingAsk
			pendingAsk = undefined
			if (ask.kind === "yesno") {
				await callUnary(task, "askResponse", {
					responseType: /^y(es)?$/i.test(input) ? "yesButtonClicked" : "noButtonClicked",
					text: input,
					images: [],
					files: [],
				}).catch((err) => console.error(`[askResponse] ${err.message}`))
			} else if (ask.kind === "plan") {
				const idx = Number.parseInt(input, 10) - 1
				const chosen = ask.options?.[idx] ?? input
				await callUnary(task, "askResponse", { responseType: "messageResponse", text: chosen, images: [], files: [] }).catch((err) =>
					console.error(`[askResponse] ${err.message}`),
				)
			} else {
				await callUnary(task, "askResponse", { responseType: "messageResponse", text: input, images: [], files: [] }).catch((err) =>
					console.error(`[askResponse] ${err.message}`),
				)
			}
			rl.prompt()
			return
		}
		if (!input) {
			rl.prompt()
			return
		}
		if (input === "exit" || input === "quit") {
			rl.close()
			process.exit(0)
		}
		if (input === "/help") {
			showHelp()
		} else if (input === "/clear") {
			await callUnary(task, "clearTask", {}).catch((err) => console.error(`[clearTask] ${err.message}`))
		} else if (input === "/cancel") {
			await callUnary(task, "cancelTask", {}).catch((err) => console.error(`[cancelTask] ${err.message}`))
		} else if (input === "/history") {
			const history = await callUnary<any>(task, "getTaskHistory", {
				favoritesOnly: false,
				searchQuery: "",
				sortBy: "",
				currentWorkspaceOnly: false,
				limit: 20,
				offset: 0,
				cloudOnly: false,
			}).catch((err) => console.error(`[getTaskHistory] ${err.message}`))
			for (const t of history?.tasks || []) console.log(`- ${t.id}  ${t.task}`)
		} else {
			await callUnary(task, "newTask", { text: input, images: [], files: [] }).catch((err) => console.error(`[newTask] ${err.message}`))
		}
		rl.prompt()
	})
	rl.on("close", () => process.exit(0))
	rl.prompt()
}

main().catch((err) => {
	console.error(`yacf CLI failed: ${err.message}`)
	process.exit(1)
})
