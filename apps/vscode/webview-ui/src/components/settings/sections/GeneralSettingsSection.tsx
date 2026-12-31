// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import FinalBuildToggle from "@/components/chat/FinalBuildToggle"
import { GRAPHIZE_EVENT } from "@shared/slashCommands"
import { useEffect, useState } from "react"
import { UiServiceClient } from "@/services/grpc-client"
import { VSCodeButton } from "@vscode/webview-ui-toolkit/react"
import { useExtensionState } from "@/context/ExtensionStateContext"
import PreferredLanguageSetting from "../PreferredLanguageSetting"
import Section from "../Section"

interface GeneralSettingsSectionProps {
	renderSectionHeader: (tabId: string) => JSX.Element | null
}

const GeneralSettingsSection = ({ renderSectionHeader }: GeneralSettingsSectionProps) => {
	const { navigateToChat } = useExtensionState()
	const [updates, setUpdates] = useState<{ checkAutomatically: boolean; autoDownload: boolean; taskCompletion: boolean; version: string }>()
	const [busy, setBusy] = useState(false)
	const [error, setError] = useState("")
	const [errorSection, setErrorSection] = useState<"updates" | "notifications">("updates")
	const [notificationStatus, setNotificationStatus] = useState("")
	async function manageUpdates(action: string) {
		setBusy(true)
		setError("")
		setErrorSection(action.startsWith("notifications:") ? "notifications" : "updates")
		if (action.startsWith("notifications:")) setNotificationStatus("")
		try {
			const result = await UiServiceClient.manageYacfUpdates({ value: action })
			setUpdates(JSON.parse(result.value))
			if (action === "notifications:test") setNotificationStatus("Submitted to the operating system. Check the notification centre if no banner appeared.")
		} catch (error) {
			setError(error instanceof Error ? error.message : "Update settings unavailable.")
		} finally {
			setBusy(false)
		}
	}
	useEffect(() => { void manageUpdates("get") }, [])
	return (
		<div>
			{renderSectionHeader("general")}
			<Section>
				<PreferredLanguageSetting />
				<p className="text-sm text-description">Remote telemetry is disabled in RimeForge.</p>
				<h3 className="text-sm font-semibold">Extension updates {updates?.version && <span className="text-description">· v{updates.version}</span>}</h3>
				<label className="flex items-center gap-2">
					<input type="checkbox" disabled={busy || !updates} checked={updates?.checkAutomatically ?? false} onChange={event => void manageUpdates(event.target.checked ? "check:on" : "check:off")} />
					Check automatically
				</label>
				<label className="flex items-center gap-2">
					<input type="checkbox" disabled={busy || !updates} checked={updates?.autoDownload ?? false} onChange={event => void manageUpdates(event.target.checked ? "download:on" : "download:off")} />
					Automatically install verified updates
				</label>
				<p className="text-xs text-description">Checks every 30 minutes. Installation and reload wait for idle tasks and saved editors. Automatic installation is opt-in.</p>
				<VSCodeButton appearance="secondary" disabled={busy} onClick={() => void manageUpdates("check")}>Check for Updates</VSCodeButton>
				{error && errorSection === "updates" && <p role="alert" className="text-[var(--vscode-errorForeground)]">{error}</p>}
				<h3 className="text-sm font-semibold">Notifications</h3>
				<label className="flex items-center gap-2">
					<input type="checkbox" disabled={busy || !updates} checked={updates?.taskCompletion ?? false} onChange={event => void manageUpdates(event.target.checked ? "notifications:on" : "notifications:off")} />
					Notify when a task or response finishes
				</label>
				<p className="text-xs text-description">Show a native desktop notification when all queued work finishes successfully, even when VS Code is minimized.</p>
				<VSCodeButton appearance="secondary" disabled={busy} onClick={() => void manageUpdates("notifications:test")}>Test desktop notification</VSCodeButton>
				<p className="text-xs text-description">Windows notification settings and Do Not Disturb still apply.</p>
				{notificationStatus && <p role="status" className="text-xs text-description">{notificationStatus}</p>}
				{error && errorSection === "notifications" && <p role="alert" className="text-[var(--vscode-errorForeground)]">{error}</p>}
				<h3 className="text-sm font-semibold">Task verification</h3>
				<FinalBuildToggle />
				<h3 className="text-sm font-semibold">Repository memory</h3>
				<p className="text-sm text-description">
					Build or refresh the project graph using the active model. Graph changes are staged until the ingestion task completes.
				</p>
				<VSCodeButton
					appearance="primary"
					onClick={() => {
						navigateToChat()
						window.dispatchEvent(new Event(GRAPHIZE_EVENT))
					}}>
					<span slot="start" className="codicon codicon-type-hierarchy" />
					Graphize this project
				</VSCodeButton>
				<p className="text-xs text-description">Uses the current Git workspace. Requires an idle local chat with no unsent draft.</p>
			</Section>
		</div>
	)
}

export default GeneralSettingsSection
