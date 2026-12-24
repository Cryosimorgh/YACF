// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import type { RimeforgeMessage } from "@shared/ExtensionMessage"

export type ChatItem = RimeforgeMessage | RimeforgeMessage[]
export type ActivityGroup = RimeforgeMessage[] & { activityRows: ChatItem[] }

export function isActivityGroup(item: ChatItem): item is ActivityGroup {
	return Array.isArray(item) && "activityRows" in item
}

function isActivity(message: RimeforgeMessage): boolean {
	// All asks stay visible: approval, follow-up, retry and completion controls.
	if (message.type !== "say") return false
	return [
		"reasoning",
		"tool",
		"command",
		"command_output",
		"browser_action_launch",
		"browser_action",
		"browser_action_result",
		"mcp_server_request_started",
		"mcp_server_response",
		"mcp_notification",
		"use_mcp_server",
		"hook_status",
		"hook_output_stream",
		"subagent",
		"use_subagents",
		"compaction",
		"conditional_rules_applied",
		"load_mcp_documentation",
	].includes(message.say ?? "")
}

function isPlainText(row: ChatItem): boolean {
	return !Array.isArray(row) && row.type === "say" && row.say === "text"
}

function isActivityRow(row: ChatItem): boolean {
	const messages = Array.isArray(row) ? row : [row]
	// A browser group can contain explanatory text, but never swallow asks,
	// errors, user prompts or completion rows.
	return (
		messages.length > 0 &&
		messages.some(isActivity) &&
		messages.every(
			(message) => isActivity(message) || (Array.isArray(row) && message.type === "say" && message.say === "text"),
		)
	)
}

/** Group the full contiguous work stack, including interleaved progress text.
 * Leave the final response, prompts, errors, and approvals as ordinary rows.
 * Compute a suffix flag once so grouping stays linear in conversation size.
 */
export function groupActivity(rows: ChatItem[]): ChatItem[] {
	const result: ChatItem[] = []
	const activity = rows.map(isActivityRow)
	const laterActivity = new Array<boolean>(rows.length)
	let seen = false
	for (let i = rows.length - 1; i >= 0; i--) {
		laterActivity[i] = seen
		if (activity[i]) seen = true
		else if (!isPlainText(rows[i])) seen = false
	}
	let pending: ChatItem[] = []
	const flush = () => {
		if (!pending.length) return
		const group = pending.flat() as ActivityGroup
		group.activityRows = pending
		result.push(group)
		pending = []
	}
	rows.forEach((row, i) => {
		if (activity[i] || (pending.length > 0 && isPlainText(row) && laterActivity[i])) {
			pending.push(row)
		} else {
			flush()
			result.push(row)
		}
	})
	flush()
	return result
}

export function promptStops(task: RimeforgeMessage, rows: ChatItem[]) {
	const stops = [{ ts: task.ts, index: 0, text: task.text || "Initial prompt" }]
	rows.forEach((row, index) => {
		for (const message of Array.isArray(row) ? row : [row]) {
			if (
				message.type === "say" &&
				message.say === "user_feedback" &&
				message.ts !== task.ts &&
				(message.text?.trim() || message.files?.length || message.images?.length)
			) {
				stops.push({ ts: message.ts, index, text: message.text || "Attachment prompt" })
			}
		}
	})
	return stops
}
