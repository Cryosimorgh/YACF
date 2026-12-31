// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { useEffect, useRef, useState } from "react"
import { UiServiceClient } from "@/services/grpc-client"
import { menuItemClass, useComposerMenuOpen } from "./ComposerIconMenu"

export default function FinalBuildToggle({ composer = false }: { composer?: boolean }) {
	const menuOpen = useComposerMenuOpen()
	const pending = useRef(false)
	const [enabled, setEnabled] = useState<boolean>()
	const [busy, setBusy] = useState(true)
	const [error, setError] = useState("")
	async function update(action: "get" | "on" | "off") {
		if (pending.current) return
		pending.current = true
		setBusy(true)
		setError("")
		try {
			const response = await UiServiceClient.manageYacfUpdates({ value: "final-verification:" + action })
			const result = JSON.parse(response.value) as { enabled: boolean }
			if (typeof result.enabled !== "boolean") throw new Error("Invalid verification setting response")
			setEnabled(result.enabled)
		} catch (error) {
			setError(error instanceof Error ? error.message : "Could not load verification setting")
		} finally {
			pending.current = false
			setBusy(false)
		}
	}
	useEffect(() => { if (menuOpen !== false) void update("get") }, [menuOpen])
	return (
		<div className="flex flex-col gap-1">
			<label className={composer ? menuItemClass : "flex items-center gap-2 cursor-pointer"} title="Require an observed successful build, compile or test after project changes. Applies when the task and queue are idle.">
				<span aria-hidden="true" className="codicon codicon-pass" />
				<span className="flex-1">Require final build</span>
				<input aria-label="Require final build" type="checkbox" checked={enabled === true} disabled={busy || enabled === undefined} onChange={event => void update(event.target.checked ? "on" : "off")} />
			</label>
			{!composer && <p className="text-xs text-description">Require a successful project build, compile or test after changes. Enabled by default. Changes apply when the current task and queued work are idle.</p>}
			{error && <div role="alert" className="text-xs text-[var(--vscode-errorForeground)]">{error} <button type="button" onClick={() => void update("get")}>Retry</button></div>}
		</div>
	)
}
