// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { getRimeforgeEnvironmentConfig } from "@rimeforge/shared/browser";
import { buildRimeforgeClientHeaders } from "../providers/rimeforge-client-headers";
import type { ModelInfo } from "./types";

export interface RimeforgeRecommendedModelEntry {
	id: string;
	name?: string;
	description?: string;
	tags?: string[];
}

export interface RimeforgeRecommendedModelsPayload {
	recommended?: RimeforgeRecommendedModelEntry[];
	rimeforgePass?: RimeforgeRecommendedModelEntry[];
	free?: RimeforgeRecommendedModelEntry[];
	rimeforgeCloud?: RimeforgeRecommendedModelEntry[];
}

type ModelCapabilities = Pick<
	ModelInfo,
	| "contextWindow"
	| "maxInputTokens"
	| "maxTokens"
	| "capabilities"
	| "reasoningOptions"
	| "pricing"
>;

const RIMEFORGE_PASS_PROVIDER_ID = "rimeforge-pass";
const RIMEFORGE_PROVIDER_ID = "rimeforge";

const RIMEFORGE_PASS_MODEL_DEFAULTS = {
	contextWindow: 128_000,
	maxInputTokens: 128_000,
	maxTokens: 8_192,
	capabilities: ["tools", "reasoning", "temperature"],
	pricing: {
		input: 0,
		output: 0,
		cacheRead: 0,
		cacheWrite: 0,
	},
} as const satisfies ModelCapabilities;

function findModelBySlug(
	entry: RimeforgeRecommendedModelEntry,
	modelsByName: Record<string, ModelInfo>,
): ModelInfo | undefined {
	const modelSlug = entry.id.split("/").at(-1) ?? entry.id;

	return modelsByName[modelSlug];
}

// Rimeforge-Pass models have only the model name (and not the lab),
// so we need to look-up using glm-5.2 instead of rimeforge-pass/glm-5.2
function buildModelsNameMap(
	openrouterModels: Record<string, ModelInfo>,
): Record<string, ModelInfo> {
	const nameMap: Record<string, ModelInfo> = {};

	for (const model of Object.values(openrouterModels)) {
		const modelSlugWithoutProvider = model.id.split("/").at(-1) ?? model.id;

		nameMap[modelSlugWithoutProvider] = model;
	}

	return nameMap;
}

/**
 * Builds the rimeforge/rimeforge-pass catalogs from the recommended-models payload,
 * borrowing each entry's capabilities from the models.dev catalog. OpenRouter
 * is the source of truth; Vercel AI Gateway is consulted only for entries
 * OpenRouter doesn't list at all, since Rimeforge's backend also routes
 * Vercel-only models (e.g. free promotions).
 */
export function normalizeRimeforgeRecommendedProviderModels(
	payload: RimeforgeRecommendedModelsPayload,
	providerModels: Record<string, Record<string, ModelInfo>>,
	options: { includeRimeforgeCloudModels?: boolean } = {},
): Record<string, Record<string, ModelInfo>> {
	const rimeforgePass = payload.rimeforgePass ?? [];
	const models: Record<string, ModelInfo> = {};
	const rimeforgeModels: Record<string, ModelInfo> = {};
	const openRouterModels = providerModels.openrouter ?? {};
	const openRouterModelsByName = buildModelsNameMap(openRouterModels);
	const vercelModels = providerModels["vercel-ai-gateway"] ?? {};
	const vercelModelsByName = buildModelsNameMap(vercelModels);

	rimeforgePass.forEach((entry) => {
		const capabilities =
			findModelBySlug(entry, openRouterModelsByName) ??
			findModelBySlug(entry, vercelModelsByName) ??
			RIMEFORGE_PASS_MODEL_DEFAULTS;

		models[entry.id] = {
			// We should use the OR name, unless there is not one (like when using defaults)
			name: entry.name,
			...capabilities,
			pricing: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
			id: entry.id,
			description: entry.description,
		};
	});

	const addRimeforgeModel = (
		entry: RimeforgeRecommendedModelEntry,
		includeInRimeforgePass: boolean,
	) => {
		const capabilities =
			openRouterModels[entry.id] ??
			findModelBySlug(entry, openRouterModelsByName) ??
			vercelModels[entry.id] ??
			findModelBySlug(entry, vercelModelsByName) ??
			RIMEFORGE_PASS_MODEL_DEFAULTS;
		// The recommended-models endpoint only sends slug-like names (e.g.
		// "deepseek-v4-flash"), so prefer the OpenRouter catalog's display name
		// for every free entry. Without this, the free overlay overwrites the
		// nice OpenRouter names in the merged rimeforge/rimeforge-pass catalogs and the
		// pickers end up rendering raw model ids for the Free section.
		const entryName =
			capabilities.name?.trim() || entry.name?.trim() || entry.id;
		// The feed bucket determines free access, regardless of the ID namespace.
		// Keep this visible even when a client has no featured-tier metadata.
		const name =
			!includeInRimeforgePass || /\(free\)$/i.test(entryName)
				? entryName
				: `${entryName} (free)`;

		const modelInfo = {
			...capabilities,
			name,
			id: entry.id,
			description: entry.description,
		};

		rimeforgeModels[entry.id] = {
			...modelInfo,
			pricing: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
		};

		if (!includeInRimeforgePass || models[entry.id]) {
			return;
		}

		models[entry.id] = {
			...modelInfo,
			pricing: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
		};
	};

	(payload.free ?? []).forEach((entry) => {
		addRimeforgeModel(entry, true);
	});
	if (options.includeRimeforgeCloudModels) {
		(payload.rimeforgeCloud ?? []).forEach((entry) => {
			addRimeforgeModel(entry, false);
		});
	}

	const result: Record<string, Record<string, ModelInfo>> = {};
	if (Object.keys(rimeforgeModels).length > 0) {
		result[RIMEFORGE_PROVIDER_ID] = rimeforgeModels;
	}
	if (rimeforgePass.length > 0) {
		result[RIMEFORGE_PASS_PROVIDER_ID] = models;
	}
	return result;
}

export async function fetchRimeforgeRecommendedModelsPayload(
	fetcher: typeof fetch = fetch,
): Promise<RimeforgeRecommendedModelsPayload> {
	const url = `${getRimeforgeEnvironmentConfig().apiBaseUrl}/api/v1/ai/rimeforge/recommended-models`;
	const response = await fetcher(url, { headers: buildRimeforgeClientHeaders() });
	if (!response.ok) {
		throw new Error(
			`Failed to load Rimeforge recommended models from ${url}: HTTP ${response.status}`,
		);
	}

	return (await response.json()) as RimeforgeRecommendedModelsPayload;
}

export async function fetchRimeforgeRecommendedProviderModels(
	fetcher: typeof fetch = fetch,
	providerModels: Record<string, Record<string, ModelInfo>>,
): Promise<Record<string, Record<string, ModelInfo>>> {
	const payload = await fetchRimeforgeRecommendedModelsPayload(fetcher);
	return normalizeRimeforgeRecommendedProviderModels(payload, providerModels);
}
