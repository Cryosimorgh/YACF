// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { isCloudTargetReady } from "@shared/cloud/cloud-sessions"
import { GRAPHIZE_EVENT, GRAPHIZE_PROMPT } from "@shared/slashCommands"
import { VSCodeButton } from "@vscode/webview-ui-toolkit/react"
import React, { useCallback, useEffect, useRef, useState } from "react"
import ChatTextArea from "@/components/chat/ChatTextArea"
import GitCompletionControls, { withGitCompletion } from "@/components/chat/GitCompletionControls"
import QuotedMessagePreview from "@/components/chat/QuotedMessagePreview"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { ChatState, MessageHandlers, ScrollBehavior } from "../../types/chatTypes"
import { hasQuoteReplies, quoteItems, removeQuote, updateQuoteReply } from "../../utils/quoteDraft"

interface InputSectionProps {
	chatState: ChatState
	messageHandlers: MessageHandlers
	scrollBehavior: ScrollBehavior
	placeholderText: string
	shouldDisableFilesAndImages: boolean
	selectFilesAndImages: () => Promise<void>
}

/**
 * Input section including quoted message preview and chat text area
 */
export const InputSection: React.FC<InputSectionProps> = ({
	chatState,
	messageHandlers,
	scrollBehavior,
	placeholderText,
	shouldDisableFilesAndImages,
	selectFilesAndImages,
}) => {
	const {
		activeQuote,
		setActiveQuote,
		inputValue,
		setInputValue,
		sendingDisabled,
		selectedImages,
		setSelectedImages,
		selectedFiles,
		setSelectedFiles,
		textAreaRef,
		handleFocusChange,
		lastMessage,
		pendingResponse,
	} = chatState

	const [gitBranch, setGitBranch] = useState("")
	const [deliveryError, setDeliveryError] = useState("")
	const [submittingDelivery, setSubmittingDelivery] = useState(false)
	const [processingAttachments, setProcessingAttachments] = useState(false)
	const deliveryInFlight = useRef(false)
	const { isAtBottom, scrollToBottomAuto } = scrollBehavior
	const { turnState, cloudSessionsEnabled, cloudTaskTarget, currentCloudTask, rimeforgeMessages = [] } = useExtensionState()
	const legacyTaskRunning =
		turnState === undefined &&
		(lastMessage?.partial === true || (lastMessage?.type === "say" && lastMessage.say === "api_req_started"))
	const allowSubmitWhileDisabled =
		turnState?.phase === "streaming" ||
		turnState?.phase === "awaiting_approval" ||
		(messageHandlers.errorRecoveryAvailable && pendingResponse === undefined && !messageHandlers.recoveryActionInFlight) ||
		legacyTaskRunning
	const cloudSelectedForNewTask =
		rimeforgeMessages.length === 0 && !!cloudSessionsEnabled && cloudTaskTarget?.target === "cloud"
	// The task-target panel above the composer shows what is still missing.
	const cloudTargetIncomplete = cloudSelectedForNewTask && !isCloudTargetReady(cloudTaskTarget)
	// Local file paths cannot be read from a cloud sandbox. Refuse the send
	// rather than silently dropping the attachments from the request.
	const cloudFilesUnsupported = cloudSelectedForNewTask && selectedFiles.length > 0
	// A provisioning sandbox has no session to queue a follow-up on yet; the draft stays in the composer.
	const submitDisabled =
		processingAttachments ||
		(sendingDisabled && !allowSubmitWhileDisabled) ||
		cloudTargetIncomplete ||
		cloudFilesUnsupported ||
		currentCloudTask?.status === "provisioning"

	const streaming = turnState?.phase === "streaming"
	const quotes = quoteItems(activeQuote)
	const hasText = !!inputValue.trim() || hasQuoteReplies(activeQuote)
	const hasAttachments = selectedImages.length > 0 || selectedFiles.length > 0
	const graphizeDisabled =
		submittingDelivery ||
		submitDisabled ||
		!!pendingResponse ||
		hasText ||
		quotes.length > 0 ||
		hasAttachments ||
		!!currentCloudTask ||
		cloudSelectedForNewTask ||
		legacyTaskRunning ||
		(rimeforgeMessages.length > 0 && turnState?.phase !== "completed")
	const graphize = useCallback(async () => {
		if (deliveryInFlight.current) return
		if (graphizeDisabled) {
			setDeliveryError("Graphize requires an idle local chat with no unsent draft, quote or attachments.")
			return
		}
		deliveryInFlight.current = true
		setSubmittingDelivery(true)
		setDeliveryError("")
		try {
			await messageHandlers.handleSendMessage(GRAPHIZE_PROMPT, [], [])
		} catch (error) {
			setDeliveryError(error instanceof Error ? error.message : "Project graph ingestion could not start.")
		} finally {
			deliveryInFlight.current = false
			setSubmittingDelivery(false)
		}
	}, [graphizeDisabled, messageHandlers])
	useEffect(() => {
		const handleGraphize = () => void graphize()
		window.addEventListener(GRAPHIZE_EVENT, handleGraphize)
		return () => window.removeEventListener(GRAPHIZE_EVENT, handleGraphize)
	}, [graphize])
	const sendDelivery = async (delivery: "queue" | "steer" | "shove") => {
		if (deliveryInFlight.current) return
		deliveryInFlight.current = true
		setSubmittingDelivery(true)
		setDeliveryError("")
		try {
			await messageHandlers.handleSendMessage(
				delivery === "queue" && !currentCloudTask && !cloudSelectedForNewTask
					? withGitCompletion(inputValue, gitBranch)
					: inputValue,
				selectedImages,
				selectedFiles,
				delivery,
			)
		} catch (error) {
			setDeliveryError(error instanceof Error ? error.message : "Follow-up could not be sent.")
		} finally {
			deliveryInFlight.current = false
			setSubmittingDelivery(false)
		}
	}

	return (
		<>
			{cloudFilesUnsupported && (
				<p className="mx-[15px] mt-[10px] mb-0 text-[11px] leading-snug text-description" role="status">
					Attached files can't be sent to a cloud sandbox. Remove them, or mention them in the prompt and let the agent
					read them from the repository.
				</p>
			)}
			{quotes.length > 0 && (
				<div aria-label="Quoted excerpts" className="mx-[15px] mt-2 max-h-[35vh] overflow-y-auto flex flex-col gap-1.5">
					<p className="m-0 text-xs text-description">Reply in a bubble or refer to its #number in the main message.</p>
					{quotes.map((quote) => (
						<QuotedMessagePreview
							key={quote.index}
							onDismiss={() => setActiveQuote((current) => removeQuote(current, quote.index))}
							onReference={() => {
								setInputValue(
									(current) => current + (current && !/\s$/.test(current) ? " " : "") + `#${quote.index} `,
								)
								textAreaRef.current?.focus()
							}}
							onReplyChange={(reply) => setActiveQuote((current) => updateQuoteReply(current, quote.index, reply))}
							quote={quote}
						/>
					))}
				</div>
			)}

			{streaming && (
				<div className="mx-3 mt-2 flex flex-col gap-2 rounded border border-editor-group-border p-2">
					<div className="text-xs text-description">Follow-up delivery</div>
					<div className="grid grid-cols-3 gap-2">
						<VSCodeButton
							appearance="secondary"
							disabled={submittingDelivery || submitDisabled || (!hasText && !hasAttachments)}
							onClick={() => void sendDelivery("queue")}
							title="Run after the current task finishes">
							Queue
						</VSCodeButton>
						<VSCodeButton
							appearance="secondary"
							disabled={submittingDelivery || submitDisabled || !hasText || hasAttachments}
							onClick={() => void sendDelivery("steer")}
							title="Add instructions at the next model request without interrupting">
							Steer
						</VSCodeButton>
						<VSCodeButton
							appearance="primary"
							disabled={submittingDelivery || submitDisabled || !hasText || hasAttachments}
							onClick={() => void sendDelivery("shove")}
							title="Interrupt generation and resume from the partial answer with your new instructions">
							Shove
						</VSCodeButton>
					</div>
					<div className="text-xs text-description">
						Queue after task · Steer at next request · Shove interrupts generation
					</div>
					{hasAttachments && <div className="text-xs text-description">Attachments require Queue.</div>}
				</div>
			)}
			{deliveryError && (
				<p className="mx-3 text-xs text-[var(--vscode-errorForeground)]" role="alert">
					{deliveryError}
				</p>
			)}
			<ChatTextArea
				activeQuote={activeQuote}
				gitCompletionControls={
					!currentCloudTask && !cloudSelectedForNewTask ? (
						<GitCompletionControls branch={gitBranch} onChange={setGitBranch} />
					) : undefined
				}
				graphizeDisabled={graphizeDisabled}
				inputValue={inputValue}
				onAttachmentProcessingChange={setProcessingAttachments}
				onFocusChange={handleFocusChange}
				onGraphize={() => void graphize()}
				onHeightChange={() => {
					if (isAtBottom) {
						scrollToBottomAuto()
					}
				}}
				onSelectFilesAndImages={selectFilesAndImages}
				onSend={() =>
					messageHandlers.handleSendMessage(
						!currentCloudTask && !cloudSelectedForNewTask && (hasText || hasAttachments)
							? withGitCompletion(inputValue, gitBranch)
							: inputValue,
						selectedImages,
						selectedFiles,
					)
				}
				placeholderText={placeholderText}
				ref={textAreaRef}
				selectedFiles={selectedFiles}
				selectedImages={selectedImages}
				sendingDisabled={submitDisabled}
				setInputValue={setInputValue}
				setSelectedFiles={setSelectedFiles}
				setSelectedImages={setSelectedImages}
				shouldDisableFilesAndImages={shouldDisableFilesAndImages}
			/>
		</>
	)
}
