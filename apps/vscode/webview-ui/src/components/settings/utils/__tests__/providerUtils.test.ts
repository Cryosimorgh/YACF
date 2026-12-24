import type { ApiConfiguration } from "@shared/api"
import { describe, expect, it } from "vitest"
import { getModeSpecificFields } from "../providerUtils"

describe("getModeSpecificFields", () => {
	it("returns undefined provider-specific fields when apiConfiguration is undefined", () => {
		const fields = getModeSpecificFields(undefined, "plan")
		expect(fields.apiProvider).toBeUndefined()
		expect(fields.openRouterModelId).toBeUndefined()
		expect(fields.rimeforgeModelId).toBeUndefined()
	})

	it("isolates each provider's saved fields so cross-provider state does not leak", () => {
		// Reproduces the original rimeforge/openrouter conflation guard: even when
		// the user has stale OpenRouter selection state and is now configured
		// for Rimeforge, Rimeforge-specific fields stay undefined until the user
		// commits a Rimeforge selection.
		const apiConfiguration: ApiConfiguration = {
			planModeApiProvider: "rimeforge",
			planModeOpenRouterModelId: "openrouter/some-model",
			planModeOpenRouterModelInfo: { description: "stale OpenRouter model" },
		} as ApiConfiguration

		const fields = getModeSpecificFields(apiConfiguration, "plan")

		expect(fields.apiProvider).toBe("rimeforge")
		expect(fields.openRouterModelId).toBe("openrouter/some-model")
		expect(fields.rimeforgeModelId).toBeUndefined()
		expect(fields.rimeforgeModelInfo).toBeUndefined()
	})
})
