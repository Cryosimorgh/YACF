import PreferredLanguageSetting from "../PreferredLanguageSetting"
import Section from "../Section"
interface GeneralSettingsSectionProps {
	renderSectionHeader: (tabId: string) => JSX.Element | null
}
const GeneralSettingsSection = ({ renderSectionHeader }: GeneralSettingsSectionProps) => (
	<div>
		{renderSectionHeader("general")}
		<Section>
			<PreferredLanguageSetting />
			<p className="text-sm text-description">Remote telemetry is disabled in YACF.</p>
		</Section>
	</div>
)
export default GeneralSettingsSection
