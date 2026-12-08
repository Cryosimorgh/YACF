// RimeForge Remote: local-only workstation bridge. Never export API credentials.
import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { homedir } from "node:os"
import path from "node:path"
import * as vscode from "vscode"
import { Logger } from "@/shared/services/Logger"
import { VscodeWebviewProvider } from "./VscodeWebviewProvider"

const origin = "http://127.0.0.1:8790"
type RemoteCommand = { id: string; action: string; taskId: string; prompt?: string }

export function startRemoteBridge(view: VscodeWebviewProvider): vscode.Disposable {
	const id = randomUUID()
	let disposed = false
	let inFlight = false
	let activeCommand = false
	let lastErrorAt = 0
	const tokenPath = path.join(homedir(), ".rimeforge", "remote", "desktop-token")
	const request = async (token: string, route: string, data: unknown) => {
		const res = await fetch(origin + route, {
			method: "POST",
			headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
			body: JSON.stringify(data),
			signal: AbortSignal.timeout(4000),
			redirect: "error",
		})
		if (!res.ok) throw new Error("Remote gateway HTTP " + res.status)
		return res.json()
	}
	const perform = async (token: string, command: RemoteCommand) => {
		let error = ""
		try {
			const controller = view.controller
			const state = controller.getRemoteTaskSnapshot()
			if (command.taskId !== state.taskId) throw new Error("Chat changed since command was submitted.")
			if (command.action === "stop") {
				if (!state.taskId) throw new Error("No active chat.")
				await controller.cancelTask()
			} else if (command.action === "new") {
				if (!controller.canApplyExtensionUpdate()) throw new Error("A task is running; stop or queue instead.")
				if (!view.getWebview()) throw new Error("Open the RimeForge sidebar once on the desktop first.")
				await controller.handleTaskCreation(command.prompt ?? "")
			} else if (command.action === "queue" || command.action === "shove") {
				if (!state.taskId) throw new Error("No active chat. Start a new chat.")
				await controller.submitYacfFollowup(command.action, command.prompt ?? "", [], [])
			} else {
				throw new Error("Unsupported remote command.")
			}
		} catch (cause) {
			error = cause instanceof Error ? cause.message.slice(0, 500) : "Command failed."
		} finally {
			activeCommand = false
			if (!disposed) await request(token, "/desktop/result", { id, commandId: command.id, error }).catch(() => {})
		}
	}
	const tick = async () => {
		if (disposed || inFlight) return
		inFlight = true
		try {
			const token = (await readFile(tokenPath, "utf8")).trim()
			if (!/^[a-f0-9]{64}$/.test(token)) return
			const folders = vscode.workspace.workspaceFolders ?? []
			if (!folders.length) return
			const state = view.controller.getRemoteTaskSnapshot()
			const result = await request(token, "/desktop/poll", {
				id, project: folders.map(folder => folder.name).join(" + ").slice(0, 180),
				focused: vscode.window.state.focused && view.isVisible(),
				ready: !!view.getWebview(),
				busy: activeCommand,
				...state,
			}) as { command?: RemoteCommand }
			if (!disposed && result.command && !activeCommand) {
				activeCommand = true
				void perform(token, result.command)
			}
		} catch (error) {
			// Gateway is opt-in: absent token or stopped gateway must not affect desktop work.
			const code = (error as { code?: string })?.code
			if (code !== "ENOENT" && Date.now() - lastErrorAt > 60_000) {
				lastErrorAt = Date.now()
				Logger.debug("[RimeForge Remote] Gateway unavailable")
			}
		} finally {
			inFlight = false
		}
	}
	const timer = setInterval(() => void tick(), 3000)
	void tick()
	return { dispose: () => { disposed = true; clearInterval(timer) } }
}
