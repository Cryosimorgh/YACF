// RimeForge Remote: local-only workstation bridge. Never export API credentials.
import { randomUUID, createHash } from "node:crypto"
import { request as httpsRequest } from "node:https"
import { readFile } from "node:fs/promises"
import { homedir, hostname } from "node:os"
import path from "node:path"
import * as vscode from "vscode"
import { Logger } from "@/shared/services/Logger"
import { VscodeWebviewProvider } from "./VscodeWebviewProvider"
import { RemoteControls } from "./rimeforge-remote-controls"
import { recordRemoteHeartbeat } from "./rimeforge-remote-setup"
import { openRemoteProject, projectCatalog, workstationId } from "./rimeforge-remote-projects"
import { withGitCompletion } from "@shared/rimeforge-git-completion"

const origin = "http://127.0.0.1:8790"
type RemoteCommand = { id: string; action: string; taskId: string; prompt?: string; targetTaskId?: string; offset?: number; controlId?: string; value?: unknown; interactionTs?: number; interactionKind?: string }
type Relay = { address: string; token: string; fingerprint: string; certificate: string; pairingVersion?: number; paused?: boolean }

export function startRemoteBridge(view: VscodeWebviewProvider): vscode.Disposable {
	const id = randomUUID()
	let disposed = false
	let inFlight = false
	let activeCommand = false
	let lastErrorAt = 0
	const tokenPath = path.join(homedir(), ".rimeforge", "remote", "desktop-token")
	const relayPath = path.join(homedir(), ".rimeforge", "remote", "relay.json")
	let history: Awaited<ReturnType<typeof view.controller.getRemoteChatList>> = []
	let historyAt = 0
	let refreshingHistory = false
	let historyPublished = false
	const controls = new RemoteControls()
	let capabilities: Awaited<ReturnType<RemoteControls["describe"]>> = []
	let catalog: Awaited<ReturnType<typeof projectCatalog>> = []
	let machineId = ""
	let refreshingControls = false
	let controlsAt = 0
	const request = async (token: string, route: string, data: unknown, relay?: Relay) => {
		if (relay) {
			const url = new URL(relay.address)
			if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) throw new Error("Invalid relay endpoint")
			const payload = JSON.stringify(data)
			return new Promise<unknown>((resolve, reject) => {
				const req = httpsRequest(new URL(route, url), {
					method: "POST", ca: relay.certificate, rejectUnauthorized: true,
					checkServerIdentity: (_host, cert) => createHash("sha256").update(cert.raw).digest("hex") === relay.fingerprint
						? undefined : new Error("Relay certificate fingerprint mismatch"),
					headers: { Authorization: "Bearer rf1d_" + token, "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) },
					signal: AbortSignal.timeout(4000),
				}, res => {
					let body = ""
					res.setEncoding("utf8")
					res.on("data", chunk => { body += chunk; if (body.length > 2_000_000) req.destroy(new Error("Relay response too large")) })
					res.on("error", reject)
					res.on("end", () => {
						if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) { reject(new Error("Relay HTTP " + res.statusCode)); return }
						try { resolve(JSON.parse(body)) } catch (error) { reject(error) }
					})
				})
				req.on("error", reject)
				req.end(payload)
			})
		}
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
	const perform = async (token: string, command: RemoteCommand, relay?: Relay) => {
		let error = ""
		let extra: { history?: unknown; total?: number } = {}
		try {
			if (!vscode.workspace.isTrusted && !["open_project","create_project"].includes(command.action)) throw new Error("Trust this workspace locally before using remote execution.")
			const controller = view.controller
			const state = controller.getRemoteTaskSnapshot()
			if (!["inspect","open_project","create_project"].includes(command.action) && command.taskId !== state.taskId) throw new Error("Chat changed since command was submitted.")
			if (command.action === "answer") {
				await controller.answerRemoteInteraction(command.taskId, command.interactionTs ?? 0, command.interactionKind ?? "", command.prompt ?? "")
			} else if (command.action === "control") {
				await controls.apply(controller, command.controlId ?? "", command.value)
				controlsAt = 0
			} else if (command.action === "open_project" || command.action === "create_project") {
				await openRemoteProject(command.targetTaskId ?? "", command.prompt ?? "", command.action === "create_project")
			} else if (command.action === "inspect") {
				extra = await controller.getRemoteChatPage(command.targetTaskId ?? "", command.offset ?? 0)
			} else if (command.action === "resume") {
				if (!controller.canApplyExtensionUpdate()) throw new Error("Current task is running; browse read-only or wait.")
				const target = command.targetTaskId ?? ""
				if (!(await controller.getRemoteChatList()).some(chat => chat.id === target)) throw new Error("Chat not found in this workspace.")
				if (controller.getRemoteTaskSnapshot().taskId !== command.taskId || !controller.canApplyExtensionUpdate()) throw new Error("Desktop task changed.")
				await controller.showTaskWithId(target)
				if (controller.getRemoteTaskSnapshot().taskId !== target) throw new Error("Chat changed during selection.")
				await controller.task.handleWebviewAskResponse("messageResponse", withGitCompletion(command.prompt ?? "", controls.pushBranch), [], [])
			} else if (command.action === "stop") {
				if (!state.taskId) throw new Error("No active chat.")
				await controller.cancelTask()
			} else if (command.action === "new") {
				if (!controller.canApplyExtensionUpdate()) throw new Error("A task is running; stop or queue instead.")
				if (!view.getWebview()) await vscode.commands.executeCommand(VscodeWebviewProvider.SIDEBAR_ID + ".focus")
				await controller.handleTaskCreation(withGitCompletion(command.prompt ?? "", controls.pushBranch))
			} else if (command.action === "queue" || command.action === "shove") {
				if (!state.taskId) throw new Error("No active chat. Start a new chat.")
				if (command.action === "queue" && controller.canApplyExtensionUpdate()) {
					await controller.task.handleWebviewAskResponse("messageResponse", withGitCompletion(command.prompt ?? "", controls.pushBranch), [], [])
				} else {
					await controller.submitYacfFollowup(command.action, withGitCompletion(command.prompt ?? "", controls.pushBranch), [], [])
				}
			} else {
				throw new Error("Unsupported remote command.")
			}
		} catch (cause) {
			error = cause instanceof Error ? cause.message.slice(0, 500) : "Command failed."
		} finally {
			activeCommand = false
			if (!disposed) await request(token, "/desktop/result", { id, commandId: command.id, error, ...extra }, relay).catch(() => {})
		}
	}
	const tick = async () => {
		if (disposed || inFlight) return
		inFlight = true
		try {
			let relay: Relay | undefined
			try { relay = JSON.parse(await readFile(relayPath, "utf8")) as Relay } catch (error) { if ((error as { code?: string }).code !== "ENOENT") throw error }
			if (relay?.paused) return
			if (relay && relay.pairingVersion !== 1) throw new Error("Reconnect using RimeForge: Remote: Connect to Relay to generate PC-owned credentials.")
			const token = relay ? relay.token : (await readFile(tokenPath, "utf8")).trim()
			if (!/^[a-f0-9]{64}$/.test(token)) return
			const folders = vscode.workspace.workspaceFolders ?? []
			if (!machineId) machineId = await workstationId()
			const state = view.controller.getRemoteTaskSnapshot()
			// Never block the heartbeat on history I/O.
			if (!refreshingHistory && Date.now() - historyAt > 30_000) {
				refreshingHistory = true
				historyAt = Date.now()
				void view.controller.getRemoteChatList().then(items => { history = items; historyPublished = false }).catch(() => {}).finally(() => { refreshingHistory = false })
			}
			if (!refreshingControls && Date.now() - controlsAt > 15_000) {
				refreshingControls = true; controlsAt = Date.now()
				void Promise.allSettled([controls.describe(view.controller).then(v => { capabilities = v }), projectCatalog().then(v => { catalog = v })]).finally(() => { refreshingControls = false })
			}
			const includeHistory = !historyPublished
			const result = await request(token, "/desktop/poll", {
				id, project: folders.map(folder => folder.name).join(" + ").slice(0, 180) || "Workspace launcher",
				workstationId: machineId, capabilities: vscode.workspace.isTrusted ? capabilities : [], catalog,
				workstation: hostname().slice(0, 180),
				...(includeHistory ? { chats: history } : {}),
				focused: vscode.window.state.focused && view.isVisible(),
				ready: folders.length > 0 && vscode.workspace.isTrusted,
				busy: activeCommand,
				...state,
			}, relay) as { command?: RemoteCommand }
			if (relay) recordRemoteHeartbeat(relay.address, relay.fingerprint)
			if (includeHistory) historyPublished = true
			if (!disposed && result.command && !activeCommand) {
				activeCommand = true
				void perform(token, result.command, relay)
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
