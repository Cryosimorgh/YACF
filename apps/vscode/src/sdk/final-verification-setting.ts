// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import type { StateManager } from "@/core/storage/StateManager"
import { isStandaloneHost } from "./vscode-terminal-execution-mode"

const key = "verification.requireFinalBuild"
type Store = Pick<StateManager, "getGlobalStateKey" | "setGlobalState" | "flushPendingState">
type Controller = { stateManager: Store; handleFinalVerificationChanged(): void }

/** Native VS Code and standalone use their respective persistent application settings. */
export async function getRequireFinalBuild(store: Store): Promise<boolean> {
	if (isStandaloneHost()) return store.getGlobalStateKey("requireFinalBuild") !== false
	try {
		const vscode = await import("vscode")
		return vscode.workspace.getConfiguration("rimeforge").get<boolean>(key, true) !== false
	} catch {
		// Hosts or test environments without the VS Code API default to verification.
		return true
	}
}

export async function manageFinalVerification(controller: Controller, action: string): Promise<{ enabled: boolean }> {
	const previous = await getRequireFinalBuild(controller.stateManager)
	if (action === "get") return { enabled: previous }
	if (action !== "on" && action !== "off") throw new Error("Invalid final verification action")
	const enabled = action === "on"
	if (previous === enabled) return { enabled }
	if (isStandaloneHost()) {
		controller.stateManager.setGlobalState("requireFinalBuild", enabled)
		await controller.stateManager.flushPendingState()
	} else {
		const vscode = await import("vscode")
		await vscode.workspace.getConfiguration("rimeforge").update(key, enabled, vscode.ConfigurationTarget.Global)
	}
	const stored = await getRequireFinalBuild(controller.stateManager)
	if (stored !== enabled) throw new Error("Final build verification preference could not be saved")
	controller.handleFinalVerificationChanged()
	return { enabled: stored }
}
