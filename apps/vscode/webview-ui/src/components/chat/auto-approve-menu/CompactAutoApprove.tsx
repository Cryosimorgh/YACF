// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { useRef, useState } from "react"
import { useAutoApproveActions } from "@/hooks/useAutoApproveActions"
import { ACTION_METADATA } from "./constants"
import ComposerIconMenu from "../ComposerIconMenu"

export default function CompactAutoApprove() {
	const { isChecked, updateAction } = useAutoApproveActions()
	const pending = useRef(false)
	const [busy, setBusy] = useState(false)
	const [error, setError] = useState("")
	const permissions = ACTION_METADATA.filter(action => action.id !== "taskReference")
	const enabledCount = permissions.filter(isChecked).length
	return (
		<ComposerIconMenu icon="codicon-shield" label="Auto-approve & task reference" displayLabel={`Auto-approve · ${enabledCount}/${permissions.length}`}>
			<div aria-label="Auto-approve permissions" className="flex flex-col gap-1 pl-3 py-1" role="group">
				{[...permissions, ...ACTION_METADATA.filter(action => action.id === "taskReference")].map(action => {
					const enabled = isChecked(action)
					const label = action.id === "taskReference" ? "Task reference" : "Auto-approve " + action.label
					return <label key={action.id} className="flex items-start gap-2 rounded px-1.5 py-1 cursor-pointer hover:bg-[var(--vscode-toolbar-hoverBackground)]">
						<input aria-label={label} checked={enabled} disabled={busy} type="checkbox" onChange={async event => {
							if (pending.current) return
							const value = event.target.checked
							pending.current = true; setBusy(true); setError("")
							try { await updateAction(action, value) }
							catch (err) { setError(err instanceof Error ? err.message : "Could not update auto-approve.") }
							finally { pending.current = false; setBusy(false) }
						}} />
						<span className="flex-1">{action.label}{action.id === "taskReference" && <span className="block text-description">Keep a local task-reference sheet across compression and restarts.</span>}</span>
						<span className={enabled ? "text-[var(--vscode-testing-iconPassed,#73c991)]" : "text-description"}>{enabled ? "On" : "Off"}</span>
					</label>
				})}
				{busy && <span role="status" className="text-description">Saving…</span>}
				{error && <span role="alert" className="text-[var(--vscode-errorForeground)]">{error}</span>}
			</div>
		</ComposerIconMenu>
	)
}
