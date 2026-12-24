// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { FALLBACK_RIMEFORGE_RECOMMENDED_MODELS, fetchRimeforgeRecommendedModels } from "@rimeforge/core"
import { RimeforgeEnv } from "@/config"
import { fetch } from "@/shared/net"

interface RimeforgeRecommendedModelData {
	id: string
	name: string
	description: string
	tags: string[]
}

export interface RimeforgeRecommendedModelsData {
	recommended: RimeforgeRecommendedModelData[]
	free: RimeforgeRecommendedModelData[]
	rimeforgePass?: RimeforgeRecommendedModelData[]
	rimeforgeCloud?: RimeforgeRecommendedModelData[]
}

const RECOMMENDED_MODELS_CACHE_TTL_MS = 60 * 60 * 1000

let pendingRefresh: Promise<RimeforgeRecommendedModelsData> | null = null
let inMemoryCache: { data: RimeforgeRecommendedModelsData; timestamp: number } | null = null

export async function refreshRimeforgeRecommendedModels(): Promise<RimeforgeRecommendedModelsData> {
	if (inMemoryCache && Date.now() - inMemoryCache.timestamp <= RECOMMENDED_MODELS_CACHE_TTL_MS) {
		return inMemoryCache.data
	}

	if (pendingRefresh) {
		return pendingRefresh
	}

	pendingRefresh = (async () => {
		try {
			return await fetchAndCacheRimeforgeRecommendedModels()
		} finally {
			pendingRefresh = null
		}
	})()

	return pendingRefresh
}

/** The last successfully fetched list, without fetching; undefined before the first success. */
export function getCachedRimeforgeRecommendedModels(): RimeforgeRecommendedModelsData | undefined {
	return inMemoryCache?.data
}

export function resetRimeforgeRecommendedModelsCacheForTests(): void {
	pendingRefresh = null
	inMemoryCache = null
}

function isFallbackRecommendedModels(data: RimeforgeRecommendedModelsData): boolean {
	return JSON.stringify(data) === JSON.stringify(FALLBACK_RIMEFORGE_RECOMMENDED_MODELS)
}

async function fetchAndCacheRimeforgeRecommendedModels(): Promise<RimeforgeRecommendedModelsData> {
	// Delegate the actual HTTP fetch + response normalization + offline fallback
	// to the SDK so the CLI/JetBrains and the extension share one implementation.
	// We pass the proxy-aware fetch (per .rimeforgerules/network.md) and the
	// extension's configured API base URL. On failure the SDK returns its own
	// fallback list.
	const result = await fetchRimeforgeRecommendedModels({
		baseUrl: RimeforgeEnv.config().apiBaseUrl,
		fetchImpl: fetch,
	})

	// Only pin a populated, non-fallback result in memory for the full TTL; a
	// transient failure (SDK returns a clone of its fallback) should be retried
	// next call.
	if ((result.recommended.length > 0 || result.free.length > 0) && !isFallbackRecommendedModels(result)) {
		inMemoryCache = { data: result, timestamp: Date.now() }
	}
	return result
}
