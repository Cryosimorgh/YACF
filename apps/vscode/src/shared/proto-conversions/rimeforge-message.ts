import {
	RimeforgeAsk as AppRimeforgeAsk,
	RimeforgeMessage as AppRimeforgeMessage,
	RimeforgeSay as AppRimeforgeSay,
} from "@shared/ExtensionMessage"
import {
	RimeforgeMessage as ProtoRimeforgeMessage,
	RimeforgeAsk,
	RimeforgeMessageType,
	RimeforgeSay,
} from "@shared/proto/rimeforge/ui"

// Helper function to convert RimeforgeAsk string to enum
function convertRimeforgeAskToProtoEnum(ask: AppRimeforgeAsk | undefined): RimeforgeAsk | undefined {
	if (!ask) {
		return undefined
	}

	const mapping: Record<AppRimeforgeAsk, RimeforgeAsk> = {
		followup: RimeforgeAsk.FOLLOWUP,
		plan_mode_respond: RimeforgeAsk.PLAN_MODE_RESPOND,
		act_mode_respond: RimeforgeAsk.ACT_MODE_RESPOND,
		command: RimeforgeAsk.COMMAND,
		command_output: RimeforgeAsk.COMMAND_OUTPUT,
		completion_result: RimeforgeAsk.COMPLETION_RESULT,
		tool: RimeforgeAsk.TOOL,
		api_req_failed: RimeforgeAsk.API_REQ_FAILED,
		resume_task: RimeforgeAsk.RESUME_TASK,
		resume_completed_task: RimeforgeAsk.RESUME_COMPLETED_TASK,
		mistake_limit_reached: RimeforgeAsk.MISTAKE_LIMIT_REACHED,
		browser_action_launch: RimeforgeAsk.BROWSER_ACTION_LAUNCH,
		use_mcp_server: RimeforgeAsk.USE_MCP_SERVER,
		new_task: RimeforgeAsk.NEW_TASK,
		condense: RimeforgeAsk.CONDENSE,
		summarize_task: RimeforgeAsk.SUMMARIZE_TASK,
		report_bug: RimeforgeAsk.REPORT_BUG,
		use_subagents: RimeforgeAsk.USE_SUBAGENTS,
	}

	const result = mapping[ask]
	if (result === undefined) {
	}
	return result
}

// Helper function to convert RimeforgeAsk enum to string
function convertProtoEnumToRimeforgeAsk(ask: RimeforgeAsk): AppRimeforgeAsk | undefined {
	if (ask === RimeforgeAsk.UNRECOGNIZED) {
		return undefined
	}

	const mapping: Record<Exclude<RimeforgeAsk, RimeforgeAsk.UNRECOGNIZED>, AppRimeforgeAsk> = {
		[RimeforgeAsk.FOLLOWUP]: "followup",
		[RimeforgeAsk.PLAN_MODE_RESPOND]: "plan_mode_respond",
		[RimeforgeAsk.ACT_MODE_RESPOND]: "act_mode_respond",
		[RimeforgeAsk.COMMAND]: "command",
		[RimeforgeAsk.COMMAND_OUTPUT]: "command_output",
		[RimeforgeAsk.COMPLETION_RESULT]: "completion_result",
		[RimeforgeAsk.TOOL]: "tool",
		[RimeforgeAsk.API_REQ_FAILED]: "api_req_failed",
		[RimeforgeAsk.RESUME_TASK]: "resume_task",
		[RimeforgeAsk.RESUME_COMPLETED_TASK]: "resume_completed_task",
		[RimeforgeAsk.MISTAKE_LIMIT_REACHED]: "mistake_limit_reached",
		[RimeforgeAsk.BROWSER_ACTION_LAUNCH]: "browser_action_launch",
		[RimeforgeAsk.USE_MCP_SERVER]: "use_mcp_server",
		[RimeforgeAsk.NEW_TASK]: "new_task",
		[RimeforgeAsk.CONDENSE]: "condense",
		[RimeforgeAsk.SUMMARIZE_TASK]: "summarize_task",
		[RimeforgeAsk.REPORT_BUG]: "report_bug",
		[RimeforgeAsk.USE_SUBAGENTS]: "use_subagents",
	}

	return mapping[ask]
}

// Helper function to convert RimeforgeSay string to enum
function convertRimeforgeSayToProtoEnum(say: AppRimeforgeSay | undefined): RimeforgeSay | undefined {
	if (!say) {
		return undefined
	}

	const mapping: Record<AppRimeforgeSay, RimeforgeSay> = {
		task: RimeforgeSay.TASK,
		error: RimeforgeSay.ERROR,
		api_req_started: RimeforgeSay.API_REQ_STARTED,
		api_req_finished: RimeforgeSay.API_REQ_FINISHED,
		text: RimeforgeSay.TEXT,
		reasoning: RimeforgeSay.REASONING,
		completion_result: RimeforgeSay.COMPLETION_RESULT_SAY,
		plan_completion_result: RimeforgeSay.PLAN_COMPLETION_RESULT,
		user_feedback: RimeforgeSay.USER_FEEDBACK,
		user_feedback_diff: RimeforgeSay.USER_FEEDBACK_DIFF,
		command: RimeforgeSay.COMMAND_SAY,
		command_output: RimeforgeSay.COMMAND_OUTPUT_SAY,
		tool: RimeforgeSay.TOOL_SAY,
		shell_integration_warning: RimeforgeSay.SHELL_INTEGRATION_WARNING,
		shell_integration_warning_with_suggestion: RimeforgeSay.SHELL_INTEGRATION_WARNING,
		browser_action_launch: RimeforgeSay.BROWSER_ACTION_LAUNCH_SAY,
		browser_action: RimeforgeSay.BROWSER_ACTION,
		browser_action_result: RimeforgeSay.BROWSER_ACTION_RESULT,
		mcp_server_request_started: RimeforgeSay.MCP_SERVER_REQUEST_STARTED,
		mcp_server_response: RimeforgeSay.MCP_SERVER_RESPONSE,
		mcp_notification: RimeforgeSay.MCP_NOTIFICATION,
		use_mcp_server: RimeforgeSay.USE_MCP_SERVER_SAY,
		diff_error: RimeforgeSay.DIFF_ERROR,
		deleted_api_reqs: RimeforgeSay.DELETED_API_REQS,
		rimeforgeignore_error: RimeforgeSay.RIMEFORGEIGNORE_ERROR,
		command_permission_denied: RimeforgeSay.COMMAND_PERMISSION_DENIED,
		checkpoint_created: RimeforgeSay.CHECKPOINT_CREATED,
		load_mcp_documentation: RimeforgeSay.LOAD_MCP_DOCUMENTATION,
		info: RimeforgeSay.INFO,
		hook_status: RimeforgeSay.HOOK_STATUS,
		hook_output_stream: RimeforgeSay.HOOK_OUTPUT_STREAM,
		conditional_rules_applied: RimeforgeSay.CONDITIONAL_RULES_APPLIED,
		subagent: RimeforgeSay.SUBAGENT_STATUS,
		use_subagents: RimeforgeSay.USE_SUBAGENTS_SAY,
		subagent_usage: RimeforgeSay.SUBAGENT_USAGE,
		compaction: RimeforgeSay.COMPACTION,
		cloud_provisioning: RimeforgeSay.CLOUD_PROVISIONING,
	}

	const result = mapping[say]

	return result
}

// Helper function to convert RimeforgeSay enum to string
function convertProtoEnumToRimeforgeSay(say: RimeforgeSay): AppRimeforgeSay | undefined {
	if (say === RimeforgeSay.UNRECOGNIZED) {
		return undefined
	}

	const mapping: Record<Exclude<RimeforgeSay, RimeforgeSay.UNRECOGNIZED>, AppRimeforgeSay> = {
		[RimeforgeSay.TASK]: "task",
		[RimeforgeSay.ERROR]: "error",
		[RimeforgeSay.API_REQ_STARTED]: "api_req_started",
		[RimeforgeSay.API_REQ_FINISHED]: "api_req_finished",
		[RimeforgeSay.TEXT]: "text",
		[RimeforgeSay.REASONING]: "reasoning",
		[RimeforgeSay.COMPLETION_RESULT_SAY]: "completion_result",
		[RimeforgeSay.PLAN_COMPLETION_RESULT]: "plan_completion_result",
		[RimeforgeSay.USER_FEEDBACK]: "user_feedback",
		[RimeforgeSay.USER_FEEDBACK_DIFF]: "user_feedback_diff",
		[RimeforgeSay.COMMAND_SAY]: "command",
		[RimeforgeSay.COMMAND_OUTPUT_SAY]: "command_output",
		[RimeforgeSay.TOOL_SAY]: "tool",
		[RimeforgeSay.SHELL_INTEGRATION_WARNING]: "shell_integration_warning",
		[RimeforgeSay.BROWSER_ACTION_LAUNCH_SAY]: "browser_action_launch",
		[RimeforgeSay.BROWSER_ACTION]: "browser_action",
		[RimeforgeSay.BROWSER_ACTION_RESULT]: "browser_action_result",
		[RimeforgeSay.MCP_SERVER_REQUEST_STARTED]: "mcp_server_request_started",
		[RimeforgeSay.MCP_SERVER_RESPONSE]: "mcp_server_response",
		[RimeforgeSay.MCP_NOTIFICATION]: "mcp_notification",
		[RimeforgeSay.USE_MCP_SERVER_SAY]: "use_mcp_server",
		[RimeforgeSay.DIFF_ERROR]: "diff_error",
		[RimeforgeSay.DELETED_API_REQS]: "deleted_api_reqs",
		[RimeforgeSay.RIMEFORGEIGNORE_ERROR]: "rimeforgeignore_error",
		[RimeforgeSay.COMMAND_PERMISSION_DENIED]: "command_permission_denied",
		[RimeforgeSay.CHECKPOINT_CREATED]: "checkpoint_created",
		[RimeforgeSay.LOAD_MCP_DOCUMENTATION]: "load_mcp_documentation",
		[RimeforgeSay.INFO]: "info",
		[RimeforgeSay.HOOK_STATUS]: "hook_status",
		[RimeforgeSay.HOOK_OUTPUT_STREAM]: "hook_output_stream",
		[RimeforgeSay.CONDITIONAL_RULES_APPLIED]: "conditional_rules_applied",
		[RimeforgeSay.SUBAGENT_STATUS]: "subagent",
		[RimeforgeSay.USE_SUBAGENTS_SAY]: "use_subagents",
		[RimeforgeSay.SUBAGENT_USAGE]: "subagent_usage",
		[RimeforgeSay.COMPACTION]: "compaction",
		[RimeforgeSay.CLOUD_PROVISIONING]: "cloud_provisioning",
	}

	return mapping[say]
}

/**
 * Convert application RimeforgeMessage to proto RimeforgeMessage
 */
export function convertRimeforgeMessageToProto(message: AppRimeforgeMessage): ProtoRimeforgeMessage {
	// For sending messages, we need to provide values for required proto fields
	const askEnum = message.ask ? convertRimeforgeAskToProtoEnum(message.ask) : undefined
	const sayEnum = message.say ? convertRimeforgeSayToProtoEnum(message.say) : undefined

	// Determine appropriate enum values based on message type
	let finalAskEnum: RimeforgeAsk = RimeforgeAsk.FOLLOWUP // Proto default
	let finalSayEnum: RimeforgeSay = RimeforgeSay.TEXT // Proto default

	if (message.type === "ask") {
		finalAskEnum = askEnum ?? RimeforgeAsk.FOLLOWUP // Use FOLLOWUP as default for ask messages
	} else if (message.type === "say") {
		finalSayEnum = sayEnum ?? RimeforgeSay.TEXT // Use TEXT as default for say messages
	}

	const protoMessage: ProtoRimeforgeMessage = {
		ts: message.ts,
		type: message.type === "ask" ? RimeforgeMessageType.ASK : RimeforgeMessageType.SAY,
		ask: finalAskEnum,
		say: finalSayEnum,
		text: message.text ?? "",
		reasoning: message.reasoning ?? "",
		images: message.images ?? [],
		files: message.files ?? [],
		partial: message.partial ?? false,
		// Convergent-replica fields (default 0 = unstamped, e.g. classic/legacy path).
		seq: message.seq ?? 0,
		epoch: message.epoch ?? 0,
		lastCheckpointHash: message.lastCheckpointHash ?? "",
		isCheckpointCheckedOut: message.isCheckpointCheckedOut ?? false,
		isOperationOutsideWorkspace: message.isOperationOutsideWorkspace ?? false,
		conversationHistoryIndex: message.conversationHistoryIndex ?? 0,
		conversationHistoryDeletedRange: message.conversationHistoryDeletedRange
			? {
					startIndex: message.conversationHistoryDeletedRange[0],
					endIndex: message.conversationHistoryDeletedRange[1],
				}
			: undefined,
		// Additional optional fields for specific ask/say types
		sayTool: undefined,
		sayBrowserAction: undefined,
		browserActionResult: undefined,
		askUseMcpServer: undefined,
		planModeResponse: undefined,
		askQuestion: undefined,
		askNewTask: undefined,
		apiReqInfo: undefined,
		modelInfo: message.modelInfo ?? undefined,
	}

	return protoMessage
}

/**
 * Convert proto RimeforgeMessage to application RimeforgeMessage
 */
export function convertProtoToRimeforgeMessage(protoMessage: ProtoRimeforgeMessage): AppRimeforgeMessage {
	const message: AppRimeforgeMessage = {
		ts: protoMessage.ts,
		type: protoMessage.type === RimeforgeMessageType.ASK ? "ask" : "say",
	}

	// Convert ask enum to string
	if (protoMessage.type === RimeforgeMessageType.ASK) {
		const ask = convertProtoEnumToRimeforgeAsk(protoMessage.ask)
		if (ask !== undefined) {
			message.ask = ask
		}
	}

	// Convert say enum to string
	if (protoMessage.type === RimeforgeMessageType.SAY) {
		const say = convertProtoEnumToRimeforgeSay(protoMessage.say)
		if (say !== undefined) {
			message.say = say
		}
	}

	// Convert other fields - preserve empty strings as they may be intentional
	if (protoMessage.text !== "") {
		message.text = protoMessage.text
	}
	if (protoMessage.reasoning !== "") {
		message.reasoning = protoMessage.reasoning
	}
	if (protoMessage.images.length > 0) {
		message.images = protoMessage.images
	}
	if (protoMessage.files.length > 0) {
		message.files = protoMessage.files
	}
	if (protoMessage.partial) {
		message.partial = protoMessage.partial
	}
	if (protoMessage.lastCheckpointHash !== "") {
		message.lastCheckpointHash = protoMessage.lastCheckpointHash
	}
	if (protoMessage.isCheckpointCheckedOut) {
		message.isCheckpointCheckedOut = protoMessage.isCheckpointCheckedOut
	}
	if (protoMessage.isOperationOutsideWorkspace) {
		message.isOperationOutsideWorkspace = protoMessage.isOperationOutsideWorkspace
	}
	if (protoMessage.conversationHistoryIndex !== 0) {
		message.conversationHistoryIndex = protoMessage.conversationHistoryIndex
	}

	// Convert conversationHistoryDeletedRange from object to tuple
	if (protoMessage.conversationHistoryDeletedRange) {
		message.conversationHistoryDeletedRange = [
			protoMessage.conversationHistoryDeletedRange.startIndex,
			protoMessage.conversationHistoryDeletedRange.endIndex,
		]
	}

	// Convergent-replica fields. 0 means unstamped (classic/legacy path) — leave undefined so
	// the webview reducer treats such messages as always-applicable rather than epoch 0.
	if (protoMessage.seq && protoMessage.seq !== 0) {
		message.seq = protoMessage.seq
	}
	if (protoMessage.epoch && protoMessage.epoch !== 0) {
		message.epoch = protoMessage.epoch
	}

	return message
}
