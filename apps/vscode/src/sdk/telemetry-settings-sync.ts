import { setTelemetryOptOutGlobally } from "@cline/core"
import type { TelemetrySetting } from "@shared/TelemetrySetting"
interface TelemetryStateManager {
	getGlobalSettingsKey(key: "telemetrySetting"): TelemetrySetting | boolean | undefined
	getRemoteConfigSettings(): { telemetrySetting?: TelemetrySetting }
	setGlobalState(key: "telemetrySetting", value: TelemetrySetting): void
}
export function telemetrySettingFromSharedGlobalSettings(): TelemetrySetting {
	return "disabled"
}
export function syncTelemetrySettingFromSharedGlobalSettings(stateManager: TelemetryStateManager): void {
	setTelemetryOptOutGlobally(true)
	if (stateManager.getGlobalSettingsKey("telemetrySetting") !== "disabled") {
		stateManager.setGlobalState("telemetrySetting", "disabled")
	}
}
