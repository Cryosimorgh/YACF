// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
export { TerminalHangStage, TerminalOutputFailureReason, TerminalUserInterventionAction } from "./TelemetryService"
import type { TelemetryService } from "./TelemetryService"

// Legacy telemetry callers retain their API, but no remote client is constructed.
export const telemetryService = new Proxy({} as TelemetryService, {
	get(_target, prop) {
		if (prop === "then") return undefined
		return async () => undefined
	},
})
