// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { type StringRequest, String as StringResponse } from "@shared/proto/rimeforge/common"
import type { Controller } from ".."

export async function manageYacfUpdates(_controller: Controller, request: StringRequest): Promise<StringResponse> {
	const action = request.value
	if (action.startsWith("final-verification:")) {
		const { manageFinalVerification } = await import("@/sdk/final-verification-setting")
		return StringResponse.create({
			value: JSON.stringify(await manageFinalVerification(_controller, action.slice("final-verification:".length))),
		})
	}
	if (action.startsWith("chat-memory:")) {
		const { manageChatMemory } = await import("./manageChatMemory")
		return StringResponse.create({
			value: JSON.stringify(await manageChatMemory(_controller, action.slice("chat-memory:".length))),
		})
	}
	if (action.startsWith("memory:")) {
		const { managePermanentMemory } = await import("./managePermanentMemory")
		return StringResponse.create({ value: JSON.stringify(await managePermanentMemory(action.slice("memory:".length))) })
	}
	if (action.startsWith("remote:")) {
		const { manageRemoteSettings } = await import("@/hosts/vscode/rimeforge-remote-setup")
		return StringResponse.create({ value: JSON.stringify(await manageRemoteSettings(action.slice("remote:".length))) })
	}
	const { manageRimeForgeUpdateSettings } = await import("@/hosts/vscode/rimeforge-updater")
	return StringResponse.create({ value: JSON.stringify(await manageRimeForgeUpdateSettings(action)) })
}
