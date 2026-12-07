// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { YacfProfileRequest, type YacfProfileResponse } from "@shared/proto/cline/models"
import { VSCodeButton } from "@vscode/webview-ui-toolkit/react"
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react"
import ClineRulesToggleModal from "@/components/cline-rules/ClineRulesToggleModal"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { ModelsServiceClient } from "@/services/grpc-client"
import ComposerIconMenu, { toolbarIconClass } from "./ComposerIconMenu"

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
	async function activateProfile(id: string) {
		if (!id || pending.current || id === data?.activeId) return
		pending.current = true
		setBusy(true)
		setError("")
		setNotice("")
		try {
			setData(await ModelsServiceClient.manageYacfProfiles(YacfProfileRequest.create({ action: "activate", id })))
			setNotice("Profile saved. The current request and queued work finish safely; the same chat then uses the selected profile.")
		} catch (error) {
			setError(error instanceof Error ? error.message : "Could not switch API profile.")
		} finally {
			pending.current = false
			setBusy(false)
		}
	}
	const profileNotice = error || notice || (!active && !busy ? "Select an API profile to enable reasoning controls." : "")
	const profileStatus = profileNotice && <div role={error ? "alert" : "status"} className="flex flex-col gap-1 text-description">
		<span>{profileNotice}</span>
		{(!active || error) && <VSCodeButton appearance="secondary" disabled={busy} onClick={() => void refresh()}>Refresh</VSCodeButton>}
	</div>
	return (
		<div className="flex shrink-0 items-center gap-0.5">
			<ClineRulesToggleModal compact onUseSkill={onUseSkill} />
			<ComposerIconMenu icon="codicon-server" label={`API profile: ${active?.name || "none"}`}>
				<label className="flex flex-col gap-1">API profile
					<select aria-label="Switch API profile in this chat" className={selectClass} disabled={busy || !data?.profiles.length} value={data?.activeId || ""} onChange={event => void activateProfile(event.target.value)}>
						{!active && <option value="">Select a saved profile</option>}
						{data?.profiles.map(profile => <option key={profile.id} value={profile.id}>{profile.name} — {profile.modelId}</option>)}
					</select>
				</label>
				{profileStatus}
			</ComposerIconMenu>
			<ComposerIconMenu icon="codicon-dashboard" label={`Reasoning effort: ${active?.reasoningEffort || "default"}`}>
				<label className="flex flex-col gap-1">Reasoning effort
					<select aria-label="Reasoning effort" className={selectClass} disabled={busy || !active} value={active?.reasoningEffort || "default"} onChange={(event) => void change("reasoningEffort", event.target.value)}>
						{effortOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
					</select>
				</label>
				{profileStatus}
			</ComposerIconMenu>
			<ComposerIconMenu icon="codicon-symbol-method" label={`Reasoning style: ${active?.reasoningStyle || "native"}`}>
				<label className="flex flex-col gap-1">Reasoning style
					<select aria-label="Reasoning style" className={selectClass} disabled={busy || !active} value={active?.reasoningStyle || "native"} onChange={(event) => void change("reasoningStyle", event.target.value)}>
						{styleOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
					</select>
				</label>
				{profileStatus}
			</ComposerIconMenu>
			{onGraphize && <button aria-label="Graphize this project" className={toolbarIconClass} disabled={graphizeDisabled} onClick={onGraphize} title="Graphize this project — build or refresh the repository graph" type="button">
				<span className="codicon codicon-type-hierarchy" aria-hidden="true" />
			</button>}
			{gitCompletionControls}
		</div>
	)
}
