import type { OnboardingModel, OnboardingModelGroup } from "@shared/rimeforge/onboarding"
import { describe, expect, it } from "vitest"
import {
	getOnboardingGroupDisplayName,
	getRecommendedModelsData,
	getRimeforgeUIOnboardingGroups,
	RIMEFORGEPASS_GROUP,
} from "../data-models"

function model(id: string, group: string): OnboardingModel {
	return {
		id,
		name: id,
		group,
		badge: "",
		score: 0,
		latency: 0,
		info: undefined,
	} as OnboardingModel
}

function groupOf(models: OnboardingModel[]): OnboardingModelGroup {
	return { models } as OnboardingModelGroup
}

describe("getRimeforgeUIOnboardingGroups", () => {
	it("buckets RimeforgePass models into the rimeforgePass group", () => {
		const result = getRimeforgeUIOnboardingGroups(
			groupOf([
				model("rimeforge-pass/glm-5.2", RIMEFORGEPASS_GROUP),
				model("free-model", "free"),
				model("anthropic/claude", "frontier"),
				model("z-ai/glm", "open source"),
			]),
		)

		expect(result.rimeforgePass).toHaveLength(1)
		expect(result.rimeforgePass[0].group).toBe(RIMEFORGEPASS_GROUP)
		expect(result.rimeforgePass[0].models.map((m) => m.id)).toEqual(["rimeforge-pass/glm-5.2"])
		expect(result.free[0].models.map((m) => m.id)).toEqual(["free-model"])
		expect(result.power.flatMap((g) => g.models.map((m) => m.id))).toEqual(["anthropic/claude", "z-ai/glm"])
	})

	it("does not bucket rimeforge-pass ids without a RimeforgePass group label", () => {
		const result = getRimeforgeUIOnboardingGroups(groupOf([model("rimeforge-pass/glm-5.2", "frontier")]))

		expect(result.rimeforgePass).toEqual([])
	})

	it("returns an empty rimeforgePass group when no RimeforgePass models are present", () => {
		const result = getRimeforgeUIOnboardingGroups(groupOf([model("free-model", "free")]))
		expect(result.rimeforgePass).toEqual([])
	})
})

describe("getRecommendedModelsData", () => {
	it("includes RimeforgePass-only responses without depending on feature-flag timing", () => {
		const result = getRecommendedModelsData({
			recommended: [],
			free: [],
			rimeforgePass: [{ id: "rimeforge-pass/glm-5.2", name: "GLM 5.1", description: "", tags: [] }],
		})

		expect(result?.rimeforgePass.map((model) => model.id)).toEqual(["rimeforge-pass/glm-5.2"])
	})

	it("keeps classic recommended/free responses and RimeforgePass responses", () => {
		const result = getRecommendedModelsData({
			recommended: [{ id: "anthropic/claude", name: "Claude", description: "", tags: [] }],
			free: [{ id: "free-model", name: "Free", description: "", tags: [] }],
			rimeforgePass: [{ id: "rimeforge-pass/glm-5.2", name: "GLM 5.1", description: "", tags: [] }],
		})

		expect(result?.recommended.map((model) => model.id)).toEqual(["anthropic/claude"])
		expect(result?.free.map((model) => model.id)).toEqual(["free-model"])
		expect(result?.rimeforgePass.map((model) => model.id)).toEqual(["rimeforge-pass/glm-5.2"])
	})

	it("returns undefined when every recommended bucket is empty", () => {
		const result = getRecommendedModelsData({ recommended: [], free: [], rimeforgePass: [] })

		expect(result).toBeUndefined()
	})
})

describe("onboarding display labels", () => {
	it("renders the canonical RimeforgePass group as a user-facing product name", () => {
		expect(getOnboardingGroupDisplayName(RIMEFORGEPASS_GROUP)).toBe("RimeforgePass")
		expect(getOnboardingGroupDisplayName("frontier")).toBe("frontier")
	})
})
