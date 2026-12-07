// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { useState } from "react"
import type { DraftQuote } from "./chat-view/utils/quoteDraft"

interface QuotedMessagePreviewProps {
	quote: DraftQuote
	onDismiss: () => void
	onReplyChange: (reply: string) => void
	onReference: () => void
}

export default function QuotedMessagePreview({ quote, onDismiss, onReplyChange, onReference }: QuotedMessagePreviewProps) {
	const [replyOpen, setReplyOpen] = useState(false)
	const [expanded, setExpanded] = useState(false)
	const label = `#${quote.index}`
	const actionClass = "rounded px-1.5 py-0.5 text-xs hover:bg-[var(--vscode-toolbar-hoverBackground)] focus-visible:outline focus-visible:outline-[var(--vscode-focusBorder)]"
	return (
		<section aria-label={`Quote ${label}`} className="rounded-md border border-editor-group-border bg-[var(--vscode-input-background)] p-2 min-w-0">
			<div className="flex items-center gap-1">
				<button type="button" className={actionClass + " font-semibold"} onClick={onReference} title={`Insert reference ${label} into the main message`}>{label}</button>
				<span className="flex-1 text-xs text-description">Quote</span>
				<button type="button" className={actionClass} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? "Collapse" : "Expand"}</button>
				<button type="button" className={actionClass} aria-expanded={replyOpen} onClick={() => setReplyOpen(!replyOpen)}>{replyOpen ? "Hide reply" : quote.reply.trim() ? "Edit reply" : "Reply"}</button>
				<button type="button" className={actionClass} aria-label={`Remove quote ${label}`} onClick={onDismiss}>×</button>
			</div>
			<div className={"mt-1 border-l-2 border-[var(--vscode-textBlockQuote-border)] pl-2 whitespace-pre-wrap break-words text-xs " + (expanded ? "" : "line-clamp-3")} title={expanded ? undefined : quote.text}>{quote.text}</div>
			{replyOpen ? (
				<textarea
					aria-label={`Reply to quote ${label}`}
					className="mt-2 block w-full resize-y rounded border border-editor-group-border bg-[var(--vscode-editor-background)] text-[var(--vscode-input-foreground)] p-1.5 text-xs"
					placeholder={`Your instructions for ${label}…`}
					rows={2}
					value={quote.reply}
					onChange={(event) => onReplyChange(event.target.value)}
				/>
			) : quote.reply.trim() ? (
				<div className="mt-1 text-xs text-description break-words whitespace-pre-wrap line-clamp-2">Reply: {quote.reply}</div>
			) : null}
		</section>
	)
}
