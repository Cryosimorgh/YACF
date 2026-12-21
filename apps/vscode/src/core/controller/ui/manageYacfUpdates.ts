// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { String as StringResponse, type StringRequest } from "@shared/proto/cline/common"
import type { Controller } from ".."
import { notifyTaskCompletion } from "@/hosts/vscode/rimeforge-desktop-notifications"

export async function manageYacfUpdates(_controller: Controller, request: StringRequest): Promise<StringResponse> {
	const vscode = await import("vscode")
	const config = vscode.workspace.getConfiguration("rimeforge")
	const action = request.value
	if (action.startsWith("chat-memory:")) {
		const { manageChatMemory } = await import("./manageChatMemory")
		return StringResponse.create({ value: JSON.stringify(await manageChatMemory(_controller, action.slice("chat-memory:".length))) })
	}
	if (action.startsWith("memory:")) {
		const { managePermanentMemory } = await import("./managePermanentMemory")
		return StringResponse.create({ value: JSON.stringify(await managePermanentMemory(action.slice("memory:".length))) })
	}
	if (action.startsWith("remote:")) {
		const { manageRemoteSettings } = await import("@/hosts/vscode/rimeforge-remote-setup")
		return StringResponse.create({ value: JSON.stringify(await manageRemoteSettings(action.slice("remote:".length))) })
	}
	if (action === "check") {
		await vscode.commands.executeCommand("rimeforge.checkForUpdates")
	} else if (action === "check:on" || action === "check:off") {
		await config.update("updates.checkAutomatically", action === "check:on", vscode.ConfigurationTarget.Global)
	} else if (action === "download:on" || action === "download:off") {
		await config.update("updates.autoDownload", action === "download:on", vscode.ConfigurationTarget.Global)
	} else if (action === "notifications:test") {
		await notifyTaskCompletion("test")
	} else if (action === "notifications:on" || action === "notifications:off") {
		await config.update("notifications.taskCompletion", action === "notifications:on", vscode.ConfigurationTarget.Global)
	} else if (action !== "get") {
		throw new Error("Unknown update action.")
	}
	return StringResponse.create({ value: JSON.stringify({
		checkAutomatically: config.get<boolean>("updates.checkAutomatically", true),
		autoDownload: config.get<boolean>("updates.autoDownload", false),
		taskCompletion: config.get<boolean>("notifications.taskCompletion", true),
		version: vscode.extensions.getExtension("cryosimorgh.rimeforge")?.packageJSON.version ?? "",
	}) })
}
