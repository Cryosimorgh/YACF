import type { OpenRouterModelInfo, RimeforgeRecommendedModel } from "@shared/proto/rimeforge/models"
import type { OnboardingModel, OnboardingModelGroup } from "@shared/rimeforge/onboarding"

export const RIMEFORGEPASS_GROUP = "rimeforge-pass"

export interface RecommendedModelsData {
	recommended: RimeforgeRecommendedModel[]
	free: RimeforgeRecommendedModel[]
	rimeforgePass: RimeforgeRecommendedModel[]
}

type RecommendedModelsResponseLike = {
	recommended?: RimeforgeRecommendedModel[]
	free?: RimeforgeRecommendedModel[]
	rimeforgePass?: RimeforgeRecommendedModel[]
}

export function getRecommendedModelsData(response: RecommendedModelsResponseLike): RecommendedModelsData | undefined {
	const recommended = response.recommended ?? []
	const free = response.free ?? []
	const rimeforgePass = response.rimeforgePass ?? []

	if (recommended.length === 0 && free.length === 0 && rimeforgePass.length === 0) {
		return undefined
	}

	return { recommended, free, rimeforgePass }
}

export interface OnboardingModelsByGroup {
	rimeforgePass: ModelGroup[]
	free: ModelGroup[]
	power: ModelGroup[]
}

interface ModelGroup {
	group: string
	models: OnboardingModel[]
}

function isRimeforgePassOnboardingModel(model: OnboardingModel): boolean {
	return model.group === RIMEFORGEPASS_GROUP
}

export function getRimeforgeUIOnboardingGroups(groupedModels: OnboardingModelGroup): OnboardingModelsByGroup {
	const { models } = groupedModels

	const rimeforgePassModels = models.filter(isRimeforgePassOnboardingModel)
	const freeModels = models.filter((m) => m.group === "free")
	const frontierModels = models.filter((m) => m.group === "frontier")
	const openSourceModels = models.filter((m) => m.group === "open source")

	return {
		rimeforgePass: rimeforgePassModels.length > 0 ? [{ group: RIMEFORGEPASS_GROUP, models: rimeforgePassModels }] : [],
		free: freeModels.length > 0 ? [{ group: "free", models: freeModels }] : [],
		power: [
			...(frontierModels.length > 0 ? [{ group: "frontier", models: frontierModels }] : []),
			...(openSourceModels.length > 0 ? [{ group: "open source", models: openSourceModels }] : []),
		],
	}
}

export function getOnboardingGroupDisplayName(group: string): string {
	if (group === RIMEFORGEPASS_GROUP) {
		return "RimeforgePass"
	}
	return group
}

export function getPriceRange(modelInfo: OpenRouterModelInfo): string {
	const prompt = Number(modelInfo.inputPrice ?? 0)
	const completion = Number(modelInfo.outputPrice ?? 0)
	const cost = prompt + completion
	if (cost === 0) {
		return "Free"
	}
	if (cost < 10) {
		return "$"
	}
	if (cost > 50) {
		return "$$$"
	}
	return "$$"
}

export function getCapabilities(modelInfo: OpenRouterModelInfo): string[] {
	const capabilities = new Set<string>()
	if (modelInfo.supportsImages) {
		capabilities.add("Images")
	}
	if (modelInfo.supportsPromptCache) {
		capabilities.add("Prompt Cache")
	}
	capabilities.add("Tools")
	return Array.from(capabilities)
}

export function getSpeedLabel(latency?: number): string {
	if (!latency) {
		return "Average"
	}
	if (latency < 1) {
		return "Instant"
	}
	if (latency < 2) {
		return "Fast"
	}
	if (latency > 5) {
		return "Slow"
	}

	return "Average"
}
