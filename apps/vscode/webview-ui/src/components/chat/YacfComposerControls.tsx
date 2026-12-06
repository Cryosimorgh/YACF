import { YacfProfileRequest, type YacfProfileResponse } from "@shared/proto/cline/models"
import { VSCodeButton } from "@vscode/webview-ui-toolkit/react"
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react"
import ClineRulesToggleModal from "@/components/cline-rules/ClineRulesToggleModal"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { ModelsServiceClient } from "@/services/grpc-client"

const effortOptions = [
	["default", "Default"],
	["none", "Off"],
	["low", "Low"],
	["medium", "Medium"],
	["high", "High"],
	["xhigh", "Extra high"],
]
const styleOptions = [
	["native", "Native"],
	["compact", "Compact"],
	["symbolic", "Symbolic"],
	["adaptive", "Adaptive"],
]
const selectClass = "box-border w-full min-w-0 rounded-sm border border-[var(--vscode-input-border,var(--vscode-widget-border,#666))] bg-[var(--vscode-input-background)] text-[var(--vscode-input-foreground)] px-2 py-1.5 text-xs"

export default function YacfComposerControls({
	gitCompletionControls,
	onUseSkill,
	onGraphize,
	graphizeDisabled,
}: {
	gitCompletionControls?: ReactNode
	onUseSkill: (name: string) => void
	onGraphize?: () => void
	graphizeDisabled?: boolean
}) {
	const [data, setData] = useState<YacfProfileResponse>()
	const [busy, setBusy] = useState(false)
	const [error, setError] = useState("")
	const [notice, setNotice] = useState("")
	const pending = useRef(false)
	const { turnState, apiConfiguration } = useExtensionState()
	const active = data?.profiles.find((profile) => profile.id === data.activeId)
	const refresh = useCallback(async () => {
		if (pending.current) return
		pending.current = true
		setBusy(true)
		setError("")
		try {
			setData(await ModelsServiceClient.manageYacfProfiles(YacfProfileRequest.create({ action: "list" })))
		} catch (error) {
			setError(error instanceof Error ? error.message : "Could not load API profile.")
		} finally {
			pending.current = false
			setBusy(false)
		}
	}, [])
	useEffect(() => {
		void refresh()
	}, [refresh, apiConfiguration?.openAiBaseUrl, apiConfiguration?.actModeOpenAiModelId, apiConfiguration?.planModeOpenAiModelId])
	useEffect(() => {
		const onFocus = () => void refresh()
		window.addEventListener("focus", onFocus)
		return () => window.removeEventListener("focus", onFocus)
	}, [refresh])

	async function change(field: "reasoningEffort" | "reasoningStyle", value: string) {
		if (!active || pending.current) return
		pending.current = true
		setBusy(true)
		setError("")
		setNotice("")
		try {
			const result = await ModelsServiceClient.manageYacfProfiles(YacfProfileRequest.create({
				action: field === "reasoningEffort" ? "setReasoningEffort" : "setReasoningStyle",
				id: active.id,
				profile: { ...active, [field]: value },
			}))
			setData(result)
			setNotice(turnState?.phase === "streaming" || turnState?.phase === "awaiting_approval"
				? "Saved. Applies when the current task and queued prompts are idle."
				: "Saved. Applies to the next task or turn after session refresh.")
		} catch (error) {
			setError(error instanceof Error ? error.message : "Could not save reasoning settings.")
		} finally {
			pending.current = false
			setBusy(false)
		}
	}
	return (
		<div className="relative flex flex-col gap-1.5 p-2">
			<div className="flex flex-wrap items-end gap-2">
				<div className="flex min-w-[88px] flex-col gap-1">
					<span className="text-xs text-description">Skills</span>
					<ClineRulesToggleModal onUseSkill={onUseSkill} />
				</div>
				<label className="flex min-w-[90px] flex-1 flex-col gap-1 text-xs text-description">
					Reasoning effort
					<select aria-label="Reasoning effort" className={selectClass} disabled={busy || !active}
						value={active?.reasoningEffort || "default"} onChange={(event) => void change("reasoningEffort", event.target.value)}>
						{effortOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
					</select>
				</label>
				<label className="flex min-w-[90px] flex-1 flex-col gap-1 text-xs text-description">
					Reasoning style
					<select aria-label="Reasoning style" className={selectClass} disabled={busy || !active}
						value={active?.reasoningStyle || "native"} onChange={(event) => void change("reasoningStyle", event.target.value)}>
						{styleOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
					</select>
				</label>
			</div>
			{onGraphize && (
				<VSCodeButton
					appearance="secondary"
					disabled={graphizeDisabled}
					onClick={onGraphize}
					title="Build or refresh the repository graph. Finish the current turn and clear the draft first.">
					<span slot="start" className="codicon codicon-type-hierarchy" />
					Graphize this project
				</VSCodeButton>
			)}
			{gitCompletionControls}
			{!active && !busy && <div className="flex items-center justify-between gap-2 text-xs text-description">
				Select an API profile to enable reasoning controls.
				<VSCodeButton appearance="secondary" onClick={() => void refresh()}>Refresh</VSCodeButton>
			</div>}
			{notice && <p className="m-0 text-xs text-description" role="status">{notice}</p>}
			{error && <div className="flex items-center justify-between gap-2">
				<p className="m-0 text-xs text-[var(--vscode-errorForeground)]" role="alert">{error}</p>
				<VSCodeButton appearance="secondary" disabled={busy} onClick={() => void refresh()}>Refresh</VSCodeButton>
			</div>}
		</div>
	)
}
