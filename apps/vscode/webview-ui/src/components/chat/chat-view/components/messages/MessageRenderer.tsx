// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.

import type { RimeforgeMessage } from "@shared/ExtensionMessage"
import type React from "react"
import { useEffect, useMemo, useState } from "react"
import BrowserSessionRow from "@/components/chat/BrowserSessionRow"
import ChatRow from "@/components/chat/ChatRow"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { cn } from "@/lib/utils"
import type { MessageHandlers } from "../../types/chatTypes"
import { findReasoningForApiReq, isToolGroup } from "../../utils/messageUtils"
import { isActivityGroup } from "../../utils/promptSections"
import { ToolGroupRenderer } from "./ToolGroupRenderer"

interface MessageRendererProps {
	index: number
	messageOrGroup: RimeforgeMessage | RimeforgeMessage[]
	groupedMessages: (RimeforgeMessage | RimeforgeMessage[])[]
	modifiedMessages: RimeforgeMessage[]
	expandedRows: Record<number, boolean>
	onToggleExpand: (ts: number, options?: { preserveAutoScroll?: boolean }) => void
	onHeightChange: (isTaller: boolean) => void
	onLastRowContentChange: () => void
	onSetQuote: (quote: string | null) => void
	inputValue: string
	messageHandlers: MessageHandlers
	footerActive: boolean
	autoCollapseActivity: boolean
}

/**
 * Specialized component for rendering different message types
 * Handles browser sessions, regular messages, and checkpoint logic
 */
const MessageRenderer: React.FC<MessageRendererProps> = ({
	index,
	messageOrGroup,
	groupedMessages,
	modifiedMessages,
	expandedRows,
	onToggleExpand,
	onHeightChange,
	onLastRowContentChange,
	onSetQuote,
	inputValue,
	messageHandlers,
	footerActive,
	autoCollapseActivity,
}) => {
	const { mode, turnState } = useExtensionState()
	const [activityOpen, setActivityOpen] = useState(!autoCollapseActivity)
	const group = isActivityGroup(messageOrGroup)
	const nextRow = groupedMessages[index + 1]
	const nextIsAnswer =
		!!nextRow &&
		!Array.isArray(nextRow) &&
		(nextRow.say === "text" ||
			nextRow.say === "completion_result" ||
			nextRow.say === "plan_completion_result" ||
			nextRow.ask === "completion_result")
	const settled = ["idle", "completed", "awaiting_followup", "error", "resumable"].includes(turnState?.phase ?? "")
	const activityFinished = group && (nextIsAnswer || (!nextRow && settled))
	// Keep the user free to reopen completed work. This effect fires on the
	// completion transition only, rather than on each streamed message update.
	useEffect(() => {
		if (group) setActivityOpen(!autoCollapseActivity)
	}, [autoCollapseActivity, group])
	useEffect(() => {
		if (activityFinished && autoCollapseActivity) setActivityOpen(false)
	}, [activityFinished, autoCollapseActivity])

	const isLastMessage = useMemo(() => index === groupedMessages?.length - 1, [groupedMessages, index])

	// Get reasoning content and response status for api_req_started messages
	const reasoningData = useMemo(() => {
		if (!Array.isArray(messageOrGroup) && messageOrGroup.say === "api_req_started") {
			// Use the same message source-of-truth that `groupedMessages` is derived from.
			return findReasoningForApiReq(messageOrGroup.ts, modifiedMessages)
		}
		return { reasoning: undefined, responseStarted: false, reasoningMessages: undefined }
	}, [messageOrGroup, modifiedMessages])

	// Tool group (low-stakes tools grouped together)
	// Determine if this is the last tool group to show active items
	const isLastToolGroup = useMemo(() => {
		if (!isToolGroup(messageOrGroup)) {
			return false
		}
		// Find the last tool group in groupedMessages
		for (let i = groupedMessages.length - 1; i >= 0; i--) {
			if (isToolGroup(groupedMessages[i])) {
				return i === index
			}
		}
		return false
	}, [messageOrGroup, groupedMessages, index])

	if (isActivityGroup(messageOrGroup)) {
		const rows = messageOrGroup.activityRows
		const thinking = messageOrGroup.some((message) => message.say === "reasoning" && message.partial)
		const active = !activityFinished && (isLastMessage || messageOrGroup.some((message) => message.partial)) && !settled
		return (
			<div className="my-1 rounded-md border border-[var(--vscode-widget-border,#555)]">
				<button
					aria-expanded={activityOpen}
					className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-xs hover:bg-[var(--vscode-list-hoverBackground)]"
					onClick={() => setActivityOpen((open) => !open)}
					type="button">
					<span className={activityOpen ? "codicon codicon-chevron-down" : "codicon codicon-chevron-right"} />
					<span className="codicon codicon-sparkle" />
					<span className="flex-1">
						{!activityFinished && (thinking || active) ? "Working…" : "Reasoning & activity"}
					</span>
					<span className="text-description">{messageOrGroup.length} events</span>
				</button>
				{activityOpen && (
					<div className="border-t border-[var(--vscode-widget-border,#555)] px-1">
						{rows.map((row, childIndex) => (
							<MessageRenderer
								autoCollapseActivity={autoCollapseActivity}
								expandedRows={expandedRows}
								footerActive={true}
								groupedMessages={rows}
								index={childIndex}
								inputValue={inputValue}
								key={Array.isArray(row) ? row[0]?.ts : row.ts}
								messageHandlers={messageHandlers}
								messageOrGroup={row}
								modifiedMessages={modifiedMessages}
								onHeightChange={onHeightChange}
								onLastRowContentChange={onLastRowContentChange}
								onSetQuote={onSetQuote}
								onToggleExpand={onToggleExpand}
							/>
						))}
					</div>
				)}
			</div>
		)
	}

	if (isToolGroup(messageOrGroup)) {
		return <ToolGroupRenderer allMessages={modifiedMessages} isLastGroup={isLastToolGroup} messages={messageOrGroup} />
	}

	// Browser session group
	if (Array.isArray(messageOrGroup)) {
		return (
			<BrowserSessionRow
				expandedRows={expandedRows}
				isLast={isLastMessage}
				key={messageOrGroup[0]?.ts}
				lastModifiedMessage={modifiedMessages.at(-1)}
				messages={messageOrGroup}
				onHeightChange={onHeightChange}
				onSetQuote={onSetQuote}
				onToggleExpand={onToggleExpand}
			/>
		)
	}

	// Regular message
	return (
		<div
			className={cn({
				"pb-2.5": isLastMessage && !footerActive,
			})}
			data-message-ts={messageOrGroup.ts}>
			<ChatRow
				inputValue={inputValue}
				isExpanded={expandedRows[messageOrGroup.ts] || false}
				isLast={isLastMessage}
				key={messageOrGroup.ts}
				lastModifiedMessage={modifiedMessages.at(-1)}
				message={messageOrGroup}
				mode={mode}
				onCancelCommand={() => messageHandlers.executeButtonAction({ type: "cancel" })}
				onHeightChange={onHeightChange}
				onLastRowContentChange={onLastRowContentChange}
				onSetQuote={onSetQuote}
				onToggleExpand={onToggleExpand}
				reasoningContent={reasoningData.reasoning}
				reasoningMessages={reasoningData.reasoningMessages}
				responseStarted={reasoningData.responseStarted}
				retryFailedRequest={messageHandlers.retryFailedRequest}
				sendMessageFromChatRow={messageHandlers.handleSendMessage}
			/>
		</div>
	)
}

/**
 * Factory function to create the itemContent callback for Virtuoso
 * This allows us to encapsulate the rendering logic while maintaining performance
 */
export const createMessageRenderer = (
	groupedMessages: (RimeforgeMessage | RimeforgeMessage[])[],
	modifiedMessages: RimeforgeMessage[],
	expandedRows: Record<number, boolean>,
	onToggleExpand: (ts: number, options?: { preserveAutoScroll?: boolean }) => void,
	onHeightChange: (isTaller: boolean) => void,
	onLastRowContentChange: () => void,
	onSetQuote: (quote: string | null) => void,
	inputValue: string,
	messageHandlers: MessageHandlers,
	footerActive: boolean,
	autoCollapseActivity = true,
) => {
	return (index: number, messageOrGroup: RimeforgeMessage | RimeforgeMessage[]) => (
		<MessageRenderer
			autoCollapseActivity={autoCollapseActivity}
			expandedRows={expandedRows}
			footerActive={footerActive}
			groupedMessages={groupedMessages}
			index={index}
			inputValue={inputValue}
			key={Array.isArray(messageOrGroup) ? messageOrGroup[0]?.ts : messageOrGroup.ts}
			messageHandlers={messageHandlers}
			messageOrGroup={messageOrGroup}
			modifiedMessages={modifiedMessages}
			onHeightChange={onHeightChange}
			onLastRowContentChange={onLastRowContentChange}
			onSetQuote={onSetQuote}
			onToggleExpand={onToggleExpand}
		/>
	)
}
