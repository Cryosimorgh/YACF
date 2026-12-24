// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import * as sdkCore from "@rimeforge/core"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { RimeforgeEnv } from "@/config"
import {
	refreshRimeforgeRecommendedModels,
	resetRimeforgeRecommendedModelsCacheForTests,
} from "../refreshRimeforgeRecommendedModels"

// The HTTP fetch + normalization + offline fallback lives in the SDK
// (`@rimeforge/core` `fetchRimeforgeRecommendedModels`). These tests cover the
// extension-side wrapper: delegation to the SDK and in-memory caching. There is
// intentionally no feature-flag gate here; onboarding must not race against the
// remote-config cache and accidentally keep the hardcoded fallback list.

describe("refreshRimeforgeRecommendedModels", () => {
	beforeEach(() => {
		resetRimeforgeRecommendedModelsCacheForTests()
		// RimeforgeEnv is not initialized in the unit-test environment; the wrapper
		// passes its apiBaseUrl to the SDK, so provide a stable stub.
		vi.spyOn(RimeforgeEnv, "config").mockReturnValue({ apiBaseUrl: "https://api.rimeforge-test.bot" } as ReturnType<
			typeof RimeforgeEnv.config
		>)
	})

	afterEach(() => {
		resetRimeforgeRecommendedModelsCacheForTests()
		vi.restoreAllMocks()
	})

	it("delegates to the SDK fetch", async () => {
		const sdkResult = {
			recommended: [{ id: "anthropic/claude-sonnet-4.6", name: "Claude Sonnet 4.6", description: "Remote", tags: ["NEW"] }],
			free: [{ id: "rimeforge-free/glm-5", name: "GLM 5", description: "Remote free", tags: [] }],
			rimeforgePass: [],
		}
		const sdkSpy = vi.spyOn(sdkCore, "fetchRimeforgeRecommendedModels").mockResolvedValue(sdkResult)

		const result = await refreshRimeforgeRecommendedModels()

		expect(sdkSpy).toHaveBeenCalledTimes(1)
		expect(result).toEqual(sdkResult)
	})

	it("uses the in-memory cache after a populated upstream result", async () => {
		const sdkResult = {
			recommended: [{ id: "google/gemini-3.1-pro-preview", name: "Gemini 3.1 Pro", description: "Remote", tags: ["NEW"] }],
			free: [],
			rimeforgePass: [],
		}
		const sdkSpy = vi.spyOn(sdkCore, "fetchRimeforgeRecommendedModels").mockResolvedValue(sdkResult)

		const firstResult = await refreshRimeforgeRecommendedModels()
		const secondResult = await refreshRimeforgeRecommendedModels()

		expect(sdkSpy).toHaveBeenCalledTimes(1)
		expect(secondResult).toEqual(firstResult)
	})

	it("does not cache the SDK fallback result", async () => {
		const sdkFallbackClone = structuredClone(sdkCore.FALLBACK_RIMEFORGE_RECOMMENDED_MODELS)
		const sdkSpy = vi
			.spyOn(sdkCore, "fetchRimeforgeRecommendedModels")
			.mockResolvedValueOnce(sdkFallbackClone)
			.mockResolvedValueOnce({
				recommended: [
					{ id: "anthropic/claude-sonnet-4.6", name: "Claude Sonnet 4.6", description: "Remote", tags: ["NEW"] },
				],
				free: [],
				rimeforgePass: [],
			})

		const firstResult = await refreshRimeforgeRecommendedModels()
		const secondResult = await refreshRimeforgeRecommendedModels()

		expect(sdkSpy).toHaveBeenCalledTimes(2)
		expect(firstResult).toEqual(sdkCore.FALLBACK_RIMEFORGE_RECOMMENDED_MODELS)
		expect(secondResult).not.toEqual(sdkCore.FALLBACK_RIMEFORGE_RECOMMENDED_MODELS)
	})
})
