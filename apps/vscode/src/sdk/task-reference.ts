// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { withTaskReference } from "@rimeforge/core"
import type { RimeforgeMessage } from "@shared/ExtensionMessage"
import type { StateManager } from "@/core/storage/StateManager"

export function syncReference(id: string, enabled: boolean, messages: RimeforgeMessage[] = []) {
	withTaskReference(id, (ref) => {
		if (!enabled) return ref.clear()
		ref.enable(
			messages
				.filter((m) => m.type === "say" && (m.say === "task" || m.say === "user_feedback"))
				.map((m) => ({ kind: "history", text: m.text ?? "", files: m.files, images: m.images?.length })),
		)
	})
}

export function stageReference(
	state: StateManager,
	id: string,
	kind: string,
	resolved: string,
	text?: string,
	images?: string[],
	files?: string[],
) {
	const settings = state.getGlobalSettingsKey("autoApprovalSettings")
	if (!settings?.actions) return
	if (!settings.actions.taskReference) return syncReference(id, false)
	if (!text?.trim() && !images?.length && !files?.length) return
	withTaskReference(id, (ref) => ref.stage(resolved, { kind, text: text ?? "", files, images: images?.length }))
}
