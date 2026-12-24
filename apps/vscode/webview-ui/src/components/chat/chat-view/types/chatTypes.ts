// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
/**
 * Shared types and interfaces for the chat view components
 */

import { RimeforgeAsk, RimeforgeMessage } from "@shared/ExtensionMessage"
import { ListRange, VirtuosoHandle } from "react-virtuoso"
import type { ButtonActionType, SubmittingButtonActionType } from "../shared/buttonConfig"
import type { QuoteDraft } from "../utils/quoteDraft"

export interface DraftSnapshot {
	revision: number
	text: string
	activeQuote: QuoteDraft
	images: string[]
	files: string[]
}

export type ButtonActionInvocation =
	| { type: SubmittingButtonActionType; draft: DraftSnapshot }
	| { type: Exclude<ButtonActionType, SubmittingButtonActionType>; draft?: never }

export interface PendingUserMessage {
	message: RimeforgeMessage
	afterTs: number
}

export interface PendingResponse {
	/** Locally unique submission id, used to avoid an older RPC clearing newer state. */
	id: number
	/** TurnState sequence observed when the RPC was sent. */
	turnStateSeq: number | undefined
	/** Raw backend message count observed when the RPC was sent (legacy fallback). */
	messageCount: number
}

/**
 * Chat state interface
 */
export interface ChatState {
	// State values
	inputValue: string
	setInputValue: React.Dispatch<React.SetStateAction<string>>
	activeQuote: QuoteDraft
	setActiveQuote: React.Dispatch<React.SetStateAction<QuoteDraft>>
	isTextAreaFocused: boolean
	setIsTextAreaFocused: React.Dispatch<React.SetStateAction<boolean>>
	selectedImages: string[]
	setSelectedImages: React.Dispatch<React.SetStateAction<string[]>>
	selectedFiles: string[]
	setSelectedFiles: React.Dispatch<React.SetStateAction<string[]>>
	getDraftSnapshot: () => DraftSnapshot
	consumeDraftSnapshot: (draft: DraftSnapshot) => void
	sendingDisabled: boolean
	setSendingDisabled: React.Dispatch<React.SetStateAction<boolean>>
	enableButtons: boolean
	setEnableButtons: React.Dispatch<React.SetStateAction<boolean>>
	primaryButtonText: string | undefined
	setPrimaryButtonText: React.Dispatch<React.SetStateAction<string | undefined>>
	secondaryButtonText: string | undefined
	setSecondaryButtonText: React.Dispatch<React.SetStateAction<string | undefined>>
	expandedRows: Record<number, boolean>
	setExpandedRows: React.Dispatch<React.SetStateAction<Record<number, boolean>>>
	pendingUserMessage: PendingUserMessage | undefined
	setPendingUserMessage: React.Dispatch<React.SetStateAction<PendingUserMessage | undefined>>
	pendingResponse: PendingResponse | undefined
	setPendingResponse: React.Dispatch<React.SetStateAction<PendingResponse | undefined>>

	// Refs
	textAreaRef: React.RefObject<HTMLTextAreaElement>

	// Derived values
	lastMessage: RimeforgeMessage | undefined
	secondLastMessage: RimeforgeMessage | undefined
	rimeforgeAsk: RimeforgeAsk | undefined
	task: RimeforgeMessage | undefined

	// Handlers
	handleFocusChange: (isFocused: boolean) => void
	clearExpandedRows: () => void
	resetState: () => void

	// Scroll-related state (will be moved to scroll hook)
	isAtBottom?: boolean
	pendingScrollToMessage?: number | null
}

/**
 * Message handlers interface
 */
export interface MessageHandlers {
	errorRecoveryAvailable: boolean
	recoveryActionInFlight: boolean
	compactTask: () => Promise<boolean>
	executeButtonAction: (invocation: ButtonActionInvocation) => Promise<boolean>
	handleSendMessage: (text: string, images: string[], files: string[], delivery?: "queue" | "steer" | "shove") => Promise<void>
	handleTaskCloseButtonClick: () => void
	retryFailedRequest: () => Promise<boolean>
	startNewTask: (source?: "chat_new_task" | "navbar") => Promise<boolean>
}

/**
 * Scroll behavior interface
 */
export interface ScrollBehavior {
	virtuosoRef: React.RefObject<VirtuosoHandle>
	scrollContainerRef: React.RefObject<HTMLDivElement>
	disableAutoScrollRef: React.MutableRefObject<boolean>
	scrollToBottomSmooth: () => void
	scrollToBottomAuto: () => void
	scrollToMessage: (messageIndex: number) => void
	toggleRowExpansion: (ts: number, options?: { preserveAutoScroll?: boolean }) => void
	handleRowHeightChange: (isTaller: boolean) => void
	handleLastRowContentChange: () => void
	isAtBottom: boolean
	setIsAtBottom: React.Dispatch<React.SetStateAction<boolean>>
	pendingScrollToMessage: number | null
	setPendingScrollToMessage: React.Dispatch<React.SetStateAction<number | null>>
	scrolledPastUserMessage: RimeforgeMessage | null
	handleRangeChanged: (range: ListRange) => void
}

/**
 * Welcome section props
 */
export interface WelcomeSectionProps {
	isVisible: boolean
	showAnnouncement: boolean
	hideAnnouncement: () => void
	showHistoryView: () => void
	telemetrySetting: string
	version: string
	taskHistory: any[]
	shouldShowQuickWins: boolean
}
