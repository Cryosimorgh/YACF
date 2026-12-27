// Local (headless) implementation of the host bridge services the core talks to
// over gRPC. Replaces the IDE host (VS Code extension / JetBrains plugin) when
// running the CLI: workspace = the directory the CLI was started in, UI calls
// print to stdout, prompts read from stdin, diffs are printed, git calls shell
// out to `git` in the workspace. No webview, no editor.
import { execFile } from "child_process"
import path from "node:path"
import { promises as fs } from "fs"
import * as grpc from "@grpc/grpc-js"
import { ReflectionService } from "@grpc/reflection"
import * as health from "grpc-health-check"
import { promisify } from "util"
import {
	type DiffServiceServer,
	DiffServiceService,
	type OpenDiffRequest,
} from "@generated/grpc-js/host/diff"
import {
	type EnvServiceServer,
	EnvServiceService,
	type GetHostVersionResponse,
} from "@generated/grpc-js/host/env"
import { type TestingServiceServer, TestingServiceService } from "@generated/grpc-js/host/testing"
import {
	type WindowServiceServer,
	WindowServiceService,
} from "@generated/grpc-js/host/window"
import {
	type WorkspaceServiceServer,
	WorkspaceServiceService,
} from "@generated/grpc-js/host/workspace"
import { getPackageDefinition } from "./utils"

const execFileAsync = promisify(execFile)

export interface LocalHostBridgeOptions {
	/** gRPC address to bind, e.g. "127.0.0.1:26041". */
	address: string
	/** Workspace root reported by getWorkspacePaths (CLI working directory). */
	workspace: string
}

type Unary = (call: any, callback: any) => void

const ok = (value: Record<string, unknown>): Unary => (_call, callback) => callback(null, value)

async function git(cwd: string, args: string[]): Promise<string> {
	const { stdout } = await execFileAsync("git", args, { cwd })
	return stdout
}

async function gitSafe(cwd: string, args: string[]): Promise<string | undefined> {
	try {
		return await git(cwd, args)
	} catch {
		return undefined
	}
}

function walkFiles(root: string, out: string[] = [], depth = 0): string[] {
	if (depth > 6) return out
	let entries: ReturnType<typeof import("fs").readdirSync>
	try {
		entries = require("fs").readdirSync(root, { withFileTypes: true })
	} catch {
		return out
	}
	for (const entry of entries) {
		if (entry.name === ".git" || entry.name === "node_modules") continue
		const full = path.join(root, entry.name)
		if (entry.isDirectory()) walkFiles(full, out, depth + 1)
		else if (entry.isFile()) out.push(full)
	}
	return out
}

export async function startLocalHostBridge({ address, workspace }: LocalHostBridgeOptions): Promise<grpc.Server> {
	const server = new grpc.Server()
	const healthImpl = new health.HealthImplementation({ "": "SERVING" })
	healthImpl.addToServer(server)

	// ---- WorkspaceService -------------------------------------------------
	const workspaceService: WorkspaceServiceServer = {
		getWorkspacePaths: (_call, callback) => callback(null, { paths: [workspace] }),
		saveOpenDocumentIfDirty: ok({ wasSaved: false }),
		getDiagnostics: ok({ fileDiagnostics: [] }),
		openProblemsPanel: ok({}),
		openInFileExplorerPanel: ok({}),
		openRimeforgeSidebarPanel: ok({}),
		openTerminalPanel: ok({}),
		executeCommandInTerminal: async (call, callback) => {
			// No terminal UI in headless mode: run it directly so the agent
			// still sees the effect, and report success.
			try {
				const shell = process.platform === "win32" ? process.env.ComSpec || "cmd.exe" : "/bin/sh"
				await execFileAsync(shell, process.platform === "win32" ? ["/d", "/s", "/c", call.request.command] : ["-c", call.request.command], { cwd: workspace })
				callback(null, { success: true })
			} catch {
				callback(null, { success: false })
			}
		},
		openFolder: ok({ success: true }),
		searchWorkspaceItems: async (call, callback) => {
			const query = String(call.request.query || "").toLowerCase()
			const limit = call.request.limit && call.request.limit > 0 ? call.request.limit : 20
			const items = walkFiles(workspace)
				.filter((p) => !query || p.toLowerCase().includes(query))
				.slice(0, limit)
				.map((p) => ({ path: path.relative(workspace, p), type: 0, label: path.basename(p) }))
			callback(null, { items })
		},
		getCommitMessageInput: (_call, callback) => callback(null, { message: "", cancelled: true }),
		getCommitDiff: async (_call, callback) => {
			const staged = await gitSafe(workspace, ["diff", "--staged"])
			if (staged?.trim()) return callback(null, { diff: staged, stagedOnly: true })
			callback(null, { diff: (await gitSafe(workspace, ["diff"])) || "", stagedOnly: false })
		},
		getCommitHistory: async (call, callback) => {
			const limit = call.request.limit && call.request.limit > 0 ? call.request.limit : 100
			const ref = call.request.branch || "HEAD"
			const branch = (await gitSafe(workspace, ["rev-parse", "--abbrev-ref", "HEAD"]))?.trim() || ref
			const out = await gitSafe(workspace, [
				"log",
				"-n",
				String(limit),
				"--format=%H%n%h%n%s%n%an%n%ad",
				"--date=short",
				ref,
			])
			const lines = out?.trim() ? out.trim().split("\n") : []
			const entries = []
			for (let i = 0; i + 4 < lines.length; i += 5) {
				entries.push({ hash: lines[i], shortHash: lines[i + 1], subject: lines[i + 2], author: lines[i + 3], date: lines[i + 4] })
			}
			callback(null, { branch, isRepo: entries.length > 0, entries })
		},
		getChangedFiles: async (_call, callback) => {
			const branch = (await gitSafe(workspace, ["rev-parse", "--abbrev-ref", "HEAD"]))?.trim() || ""
			let ahead = 0
			let behind = 0
			const counts = await gitSafe(workspace, ["rev-list", "--left-right", "--count", "HEAD...@{u}"])
			if (counts) {
				const [a, b] = counts.trim().split(/\s+/).map((n) => Number(n) || 0)
				ahead = a
				behind = b
			}
			const status = await gitSafe(workspace, ["status", "--porcelain"])
			const files = (status || "")
				.split("\n")
				.filter((l) => l.length >= 3)
				.map((line) => ({
					path: line.slice(3).trim(),
					status: line.slice(0, 2).trim() || "untracked",
					isStaged: line[0] !== " " && line[0] !== "?",
				}))
			callback(null, { branch, ahead, behind, files })
		},
		createCommit: async (call, callback) => {
			if (call.request.all) await gitSafe(workspace, ["add", "-A"])
			const out = await gitSafe(workspace, ["commit", "-m", call.request.message])
			callback(null, { success: !!out, message: out || "", commitHash: (await gitSafe(workspace, ["rev-parse", "HEAD"]))?.trim() || "" })
		},
		stashChanges: async (call, callback) => {
			const out = await gitSafe(workspace, ["stash", "push", "-m", call.request.message || ""])
			callback(null, { success: !!out, stashRef: "stash@{0}", message: out || "" })
		},
		openCommitDiff: ok({ success: true }),
	} as WorkspaceServiceServer

	// ---- EnvService --------------------------------------------------------
	const envService: EnvServiceServer = {
		clipboardWriteText: ok({}),
		clipboardReadText: ok({ value: "" }),
		getHostVersion: (_call, callback) =>
			callback(null, { platform: "CLI", version: process.version, rimeforgeType: "CLI", rimeforgeVersion: "" } as GetHostVersionResponse),
		getIdeRedirectUri: ok({ value: "" }),
		getTelemetrySettings: ok({ isEnabled: 2, errorLevel: "all" }),
		subscribeToTelemetrySettings: (call) => call.end(),
		shutdown: ok({}),
		debugLog: (call, callback) => {
			console.error(`[hostbridge] ${call.request.value}`)
			callback(null, {})
		},
		openExternal: (call, callback) => {
			// Headless hosts display links instead of spawning an untrusted URL via cmd.exe.
			console.log(`[open URL] ${call.request.value}`)
			callback(null, {})
		},
	} as EnvServiceServer

	// ---- WindowService -----------------------------------------------------
	const windowService: WindowServiceServer = {
		showTextDocument: (call, callback) => {
			console.log(`[open] ${call.request.path}`)
			callback(null, { documentPath: call.request.path, viewColumn: 1, isActive: true })
		},
		showOpenDialogue: ok({ paths: [] }),
		showMessage: (call, callback) => {
			console.log(`[host] ${call.request.message}`)
			callback(null, {})
		},
		showInputBox: (_call, callback) => callback(null, { response: undefined }),
		showSaveDialog: ok({}),
		openFile: (call, callback) => {
			console.log(`[open] ${call.request.filePath}`)
			callback(null, {})
		},
		openSettings: ok({}),
		getOpenTabs: ok({ paths: [] }),
		getVisibleTabs: ok({ paths: [] }),
		getActiveEditor: ok({}),
	} as WindowServiceServer

	// ---- DiffService --------------------------------------------------------
	const diffService: DiffServiceServer = {
		openDiff: (call, callback) => {
			const req = call.request as OpenDiffRequest
			console.log(`--- diff: ${req.path || ""} ---`)
			if (req.content) console.log(req.content)
			callback(null, { diffId: `cli-diff-${Date.now()}` })
		},
		// The request only carries a diff id (content was supplied to openDiff,
		// which already printed it), so there is no file to re-read here.
		getDocumentText: ok({ content: "" }),
		replaceText: ok({}),
		scrollDiff: ok({}),
		truncateDocument: ok({}),
		saveDocument: ok({}),
		closeAllDiffs: ok({}),
		openMultiFileDiff: (call, callback) => {
			for (const d of call.request.diffs || []) {
				console.log(`--- diff: ${d.filePath} ---`)
				if (d.rightContent) console.log(d.rightContent)
			}
			callback(null, {})
		},
	} as DiffServiceServer

	const testingService: TestingServiceServer = {
		getWebviewHtml: ok({ html: "" }),
	} as TestingServiceServer

	server.addService(WorkspaceServiceService, workspaceService)
	server.addService(EnvServiceService, envService)
	server.addService(WindowServiceService, windowService)
	server.addService(DiffServiceService, diffService)
	server.addService(TestingServiceService, testingService)

	const packageDefinition = getPackageDefinition()
	const reflection = new ReflectionService(packageDefinition, {
		services: Object.keys(packageDefinition).filter((n) => n.startsWith("host.") || n.startsWith("grpc.health")),
	})
	reflection.addToServer(server)

	await new Promise<void>((resolve, reject) => {
		server.bindAsync(address, grpc.ServerCredentials.createInsecure(), (err) => {
			if (err) reject(err)
			else {
				server.start()
				resolve()
			}
		})
	})
	console.error(`Local hostbridge listening on ${address} (workspace: ${workspace})`)
	return server
}
