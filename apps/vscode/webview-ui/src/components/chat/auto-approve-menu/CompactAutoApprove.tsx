// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { useRef, useState } from "react"
import { useAutoApproveActions } from "@/hooks/useAutoApproveActions"
import { ACTION_METADATA } from "./constants"

export default function CompactAutoApprove() {
	const { isChecked, updateAction } = useAutoApproveActions()
	const pending = useRef(false)
	const [busy, setBusy] = useState(false)
	const [error, setError] = useState("")
	return (
		<div aria-label="Auto-approve permissions" className="flex shrink-0 items-center gap-0.5" role="group">
			{ACTION_METADATA.map((action) => {
				const enabled = isChecked(action)
				const label = action.id === "taskReference" ? `Task reference: ${enabled ? "on" : "off"}. Keep prompts and work notes locally for this chat across compression and restarts. Turn off to clear this chat’s sheet.` : `Auto-approve ${action.label}: ${enabled ? "on" : "off"}`
				return (
					<button
						aria-label={label}
						aria-pressed={enabled}
						className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border-0 p-0 cursor-pointer hover:bg-[var(--vscode-toolbar-hoverBackground)] focus-visible:outline focus-visible:outline-1 ${enabled ? "text-[var(--vscode-testing-iconPassed,#73c991)]" : "text-description opacity-60"}`}
						disabled={busy}
						key={action.id}
						onClick={async () => {
							if (pending.current) return
							pending.current = true
							setBusy(true)
							setError("")
							try { await updateAction(action, !enabled) }
							catch (err) { setError(err instanceof Error ? err.message : "Could not update auto-approve.") }
							finally { pending.current = false; setBusy(false) }
						}}
						title={label}
						type="button">
						<span aria-hidden="true" className={`codicon ${action.icon}`} />
					</button>
				)
			})}
			{error && <span aria-label={error} className="codicon codicon-error text-[var(--vscode-errorForeground)]" role="alert" title={error} />}
		</div>
	)
}
