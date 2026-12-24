"use client";

import { Check, ChevronDown, ChevronRight, Copy, X } from "lucide-react";
import { type HTMLAttributes, type ReactNode, type Ref, useState } from "react";

export interface AgentChangesPanelProps extends HTMLAttributes<HTMLDivElement> {
	title: string;
	fileCount: number | string;
	onClose: () => void;
	closeButtonRef?: Ref<HTMLButtonElement>;
	notice?: ReactNode;
	emptyMessage?: ReactNode;
	renderScroll?: (content: ReactNode) => ReactNode;
}

/** Presentation only: hosts own the source of changes and conversation focus. */
export function AgentChangesPanel({
	title,
	fileCount,
	onClose,
	closeButtonRef,
	notice,
	emptyMessage,
	renderScroll,
	children,
	className = "",
	...props
}: AgentChangesPanelProps) {
	const content = (
		<>
			{notice && (
				<div className="rimeforge-ui-agent-changes__notice px-4 py-3 text-rimeforge-ui-xs text-rimeforge-ui-muted-foreground">
					{notice}
				</div>
			)}
			{emptyMessage ? (
				<div className="rimeforge-ui-agent-changes__empty flex h-full items-center justify-center px-4 py-16 text-rimeforge-ui-sm text-rimeforge-ui-muted-foreground">
					{emptyMessage}
				</div>
			) : (
				children
			)}
		</>
	);
	return (
		<div
			{...props}
			className={`rimeforge-ui-agent-changes flex h-full min-h-0 flex-col overflow-hidden ${className}`}
		>
			<div className="rimeforge-ui-agent-changes__header flex h-10 shrink-0 items-center justify-between border-b border-rimeforge-ui-border bg-rimeforge-ui-card px-4">
				<div className="rimeforge-ui-agent-changes__heading flex items-center gap-3">
					<span className="text-rimeforge-ui-xs font-medium text-rimeforge-ui-foreground">
						{title}
					</span>
					<span className="rimeforge-ui-agent-changes__count rounded bg-rimeforge-ui-secondary px-1.5 py-0.5 text-rimeforge-ui-xxs font-rimeforge-ui-mono text-rimeforge-ui-muted-foreground">
						Files: {fileCount}
					</span>
				</div>
				<div className="flex items-center gap-2 text-rimeforge-ui-xs font-rimeforge-ui-mono">
					<button
						ref={closeButtonRef}
						className="rimeforge-ui-agent-changes__action rounded-md p-1 text-rimeforge-ui-muted-foreground hover:bg-rimeforge-ui-surface-hover hover:text-rimeforge-ui-foreground transition-colors"
						aria-label="Close diff view"
						type="button"
						onClick={onClose}
					>
						<X className="h-4 w-4" />
					</button>
				</div>
			</div>
			{renderScroll ? (
				renderScroll(content)
			) : (
				<div className="rimeforge-ui-agent-changes__scroll min-h-0 flex-1 overflow-auto">
					{content}
				</div>
			)}
		</div>
	);
}

export interface AgentChangedFileProps {
	path: string;
	additions: number;
	deletions: number;
	onCopyPath: () => void;
	copied?: boolean;
	expanded?: boolean;
	onExpandedChange?: (expanded: boolean) => void;
	/** Host-specific actions, such as a native editor menu. */
	actions?: ReactNode;
	children: ReactNode;
}

export function AgentChangedFile({
	path,
	additions,
	deletions,
	onCopyPath,
	copied = false,
	expanded: controlledExpanded,
	onExpandedChange,
	actions,
	children,
}: AgentChangedFileProps) {
	const [localExpanded, setLocalExpanded] = useState(true);
	const expanded = controlledExpanded ?? localExpanded;
	const toggle = () => {
		setLocalExpanded(!expanded);
		onExpandedChange?.(!expanded);
	};
	return (
		<div className="rimeforge-ui-agent-changes__file border-b border-rimeforge-ui-border">
			{/* group preserves hover reveal for host-provided native actions. */}
			<div className="rimeforge-ui-agent-changes__file-header group flex w-full items-center gap-2 bg-rimeforge-ui-card/80 px-4 py-2 hover:bg-rimeforge-ui-surface-hover-lighter transition-colors">
				<button
					aria-expanded={expanded}
					className="rimeforge-ui-agent-changes__toggle flex min-w-0 shrink items-center gap-2 text-left"
					onClick={toggle}
					type="button"
				>
					{expanded ? (
						<ChevronDown className="h-3.5 w-3.5 shrink-0 text-rimeforge-ui-muted-foreground" />
					) : (
						<ChevronRight className="h-3.5 w-3.5 shrink-0 text-rimeforge-ui-muted-foreground" />
					)}
					<span className="min-w-0 truncate font-rimeforge-ui-mono text-rimeforge-ui-xs text-rimeforge-ui-foreground">
						{path}
					</span>
				</button>
				<button
					className={`rimeforge-ui-agent-changes__action rimeforge-ui-agent-changes__copy shrink-0 rounded-md p-1 transition-opacity hover:bg-rimeforge-ui-surface-hover hover:text-rimeforge-ui-foreground focus-visible:opacity-100 group-hover:opacity-100 ${copied ? "opacity-100 text-rimeforge-ui-primary" : "opacity-0 text-rimeforge-ui-muted-foreground"}`}
					data-copied={copied || undefined}
					aria-label={`Copy file path for ${path}`}
					title="Copy file path"
					type="button"
					onClick={onCopyPath}
				>
					{copied ? (
						<Check className="h-3.5 w-3.5" />
					) : (
						<Copy className="h-3.5 w-3.5" />
					)}
				</button>
				<button
					aria-hidden
					className="rimeforge-ui-agent-changes__spacer h-6 min-w-0 flex-1 cursor-pointer"
					onClick={toggle}
					tabIndex={-1}
					type="button"
				/>
				{actions}
				<span className="rimeforge-ui-agent-changes__additions shrink-0 font-rimeforge-ui-mono text-[11px] text-rimeforge-ui-success-text">
					+{additions}
				</span>
				<span className="rimeforge-ui-agent-changes__deletions shrink-0 font-rimeforge-ui-mono text-[11px] text-rimeforge-ui-destructive">
					-{deletions}
				</span>
			</div>
			{expanded && (
				<div className="rimeforge-ui-agent-changes__content space-y-2 border-t border-rimeforge-ui-border bg-rimeforge-ui-card/40 px-4 py-3">
					{children}
				</div>
			)}
		</div>
	);
}
