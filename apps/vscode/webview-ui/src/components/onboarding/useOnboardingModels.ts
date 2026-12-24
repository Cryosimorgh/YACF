import { buildModelInfoNameMap, type ModelInfo, resolveRimeforgePassModelInfo } from "@shared/api"
import { EmptyRequest } from "@shared/proto/rimeforge/common"
import type { RimeforgeRecommendedModel } from "@shared/proto/rimeforge/models"
import { type OnboardingModel, type OnboardingModelGroup, RIMEFORGE_ONBOARDING_MODELS } from "@shared/rimeforge/onboarding"
import { useEffect, useMemo, useState } from "react"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { useProviderModels } from "@/hooks/useProviderModels"
import { ModelsServiceClient } from "@/services/grpc-client"
import { getRecommendedModelsData, type RecommendedModelsData, RIMEFORGEPASS_GROUP } from "./data-models"

type OnboardingModelsStatus = "loading" | "success" | "empty"

export interface UseOnboardingModelsResult {
	status: OnboardingModelsStatus
	models: OnboardingModelGroup
}

function toOnboardingModel(
	rec: RimeforgeRecommendedModel,
	group: string,
	fallbackBadge: string,
	modelCatalog: Record<string, ModelInfo>,
): OnboardingModel {
	const catalogInfo = modelCatalog[rec.id]
	const tag = rec.tags?.[0] ?? ""
	const badge = tag || fallbackBadge

	return {
		id: rec.id,
		// Names arrive display-ready from the recommended-models RPC
		name: rec.name || rec.id,
		group,
		badge,
		score: 0,
		latency: 0,
		info: catalogInfo
			? {
					contextWindow: catalogInfo.contextWindow ?? 0,
					supportsImages: catalogInfo.supportsImages ?? false,
					supportsPromptCache: catalogInfo.supportsPromptCache ?? false,
					inputPrice: catalogInfo.inputPrice ?? 0,
					outputPrice: catalogInfo.outputPrice ?? 0,
					tiers: catalogInfo.tiers ?? [],
				}
			: undefined,
	}
}

type FetchState = { status: "loading" } | { status: "success"; data: RecommendedModelsData } | { status: "empty" }

export function useOnboardingModels(): UseOnboardingModelsResult {
	const { openRouterModels } = useExtensionState()
	const { models: rimeforgeModels } = useProviderModels("rimeforge")
	const [fetchState, setFetchState] = useState<FetchState>({ status: "loading" })

	useEffect(() => {
		let cancelled = false

		const refreshRecommendedModels = async () => {
			try {
				const response = await ModelsServiceClient.refreshRimeforgeRecommendedModelsRpc(EmptyRequest.create({}))
				if (!cancelled) {
					const data = getRecommendedModelsData(response)
					if (!data) {
						setFetchState({ status: "empty" })
					} else {
						setFetchState({ status: "success", data })
					}
				}
			} catch {
				if (!cancelled) {
					setFetchState({ status: "empty" })
				}
			}
		}

		refreshRecommendedModels()

		return () => {
			cancelled = true
		}
	}, [])

	// Merge openRouter and rimeforge models into a single catalog for lookups
	const modelCatalog = useMemo<Record<string, ModelInfo>>(() => {
		return { ...openRouterModels, ...(rimeforgeModels ?? {}) }
	}, [openRouterModels, rimeforgeModels])

	// RimeforgePass model IDs omit the upstream lab (e.g. "rimeforge-pass/glm-5.2"), so look up
	// capabilities via the model slug against the OpenRouter catalog, falling back to
	// conservative RimeforgePass defaults. Mirrors RimeforgePassProvider's resolution.
	const openRouterModelsByName = useMemo(() => buildModelInfoNameMap(openRouterModels), [openRouterModels])

	return useMemo<UseOnboardingModelsResult>(() => {
		if (fetchState.status !== "success") {
			return { status: fetchState.status, models: { models: RIMEFORGE_ONBOARDING_MODELS } }
		}

		const { data } = fetchState
		const freeModels = data.free.map((rec) => toOnboardingModel(rec, "free", "Free", modelCatalog))
		const frontierModels = data.recommended.map((rec) => toOnboardingModel(rec, "frontier", "", modelCatalog))
		const rimeforgePassCatalog = Object.fromEntries(
			data.rimeforgePass.map((rec) => [rec.id, resolveRimeforgePassModelInfo(rec.id, openRouterModelsByName)]),
		)
		const rimeforgePassModels = data.rimeforgePass.map((rec) =>
			toOnboardingModel(rec, RIMEFORGEPASS_GROUP, "", rimeforgePassCatalog),
		)

		return { status: "success", models: { models: [...rimeforgePassModels, ...freeModels, ...frontierModels] } }
	}, [fetchState, modelCatalog, openRouterModelsByName])
}
