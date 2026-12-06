import { GRAPHIZE_EVENT } from "@shared/slashCommands"
import { VSCodeButton } from "@vscode/webview-ui-toolkit/react"
import { useExtensionState } from "@/context/ExtensionStateContext"
import PreferredLanguageSetting from "../PreferredLanguageSetting"
import Section from "../Section"

interface GeneralSettingsSectionProps {
	renderSectionHeader: (tabId: string) => JSX.Element | null
}

const GeneralSettingsSection = ({ renderSectionHeader }: GeneralSettingsSectionProps) => {
	const { navigateToChat } = useExtensionState()
	return (
		<div>
			{renderSectionHeader("general")}
			<Section>
				<PreferredLanguageSetting />
				<p className="text-sm text-description">Remote telemetry is disabled in Rimeforge.</p>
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
