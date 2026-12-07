// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import type { ClineMessage } from "@shared/ExtensionMessage"

export type ChatItem = ClineMessage | ClineMessage[]
export type ActivityGroup = ClineMessage[] & { activityRows: ChatItem[] }

export function isActivityGroup(item: ChatItem): item is ActivityGroup {
	return Array.isArray(item) && "activityRows" in item
}

function isActivity(message: ClineMessage): boolean {
	// All asks stay visible: approval, follow-up, retry and completion controls.
	if (message.type !== "say") return false
	return [
		"reasoning", "tool", "command", "command_output", "browser_action_launch",
		"browser_action", "browser_action_result", "mcp_server_request_started",
		"mcp_server_response", "mcp_notification", "use_mcp_server", "hook_status",
		"hook_output_stream", "subagent", "use_subagents", "compaction",
		"conditional_rules_applied", "load_mcp_documentation",
	].includes(message.say ?? "")
}

/** Preserve original chronology, tool groups and all actionable/error rows. */
export function groupActivity(rows: ChatItem[]): ChatItem[] {
	const result: ChatItem[] = []
	let pending: ChatItem[] = []
	const flush = () => {
		if (!pending.length) return
		const group = pending.flat() as ActivityGroup
		group.activityRows = pending
		result.push(group)
		pending = []
	}
	for (const row of rows) {
		const messages = Array.isArray(row) ? row : [row]
		if (messages.length && messages.every(isActivity)) pending.push(row)
		else {
			flush()
			result.push(row)
		}
	}
	flush()
	return result
}

export function promptStops(task: ClineMessage, rows: ChatItem[]) {
	const stops = [{ ts: task.ts, index: 0, text: task.text || "Initial prompt" }]
	rows.forEach((row, index) => {
		for (const message of Array.isArray(row) ? row : [row]) {
			if (message.type === "say" && message.say === "user_feedback" && message.ts !== task.ts &&
				(message.text?.trim() || message.files?.length || message.images?.length)) {
				stops.push({ ts: message.ts, index, text: message.text || "Attachment prompt" })
			}
		}
	})
	return stops
}
