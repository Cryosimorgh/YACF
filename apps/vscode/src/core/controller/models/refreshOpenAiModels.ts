import { createRelayInferenceFetch, isRelayInferenceUrl, normalizeRelayKey } from "@/sdk/relay-inference"
// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { StringArray } from "@shared/proto/rimeforge/common"
import { OpenAiModelsRequest } from "@shared/proto/rimeforge/models"
import type { AxiosRequestConfig } from "axios"
import axios from "axios"
import { parseProviderId } from "@/sdk/model-catalog/provider-id"
import { getAxiosSettings } from "@/shared/net"
import { Logger } from "@/shared/services/Logger"
import { Controller } from ".."

/**
 * Fetches available models from the OpenAI API
 * @param controller The controller instance
 * @param request Request containing the base URL and API key
 * @returns Array of model names
 */
export async function refreshOpenAiModels(controller: Controller, request: OpenAiModelsRequest): Promise<StringArray> {
	try {
		const provider = parseProviderId(request.providerId || "openai")
		if (provider !== "openai") return StringArray.create({ values: [] })
		const providerConfig = controller.getProviderConfigStore().read(provider)
		// Trailing slashes would produce "<baseUrl>//models", which many
		// servers reject even though chat completions still work (the AI SDK
		// normalizes the base URL for those).
		const baseUrl = providerConfig.baseUrl?.trim().replace(/\/+$/, "")
		const apiKey = providerConfig.apiKey

		if (!baseUrl) {
			return StringArray.create({ values: [] })
		}

		if (!URL.canParse(baseUrl) || !["http:", "https:"].includes(new URL(baseUrl).protocol)) {
			return StringArray.create({ values: [] })
		}

		if (isRelayInferenceUrl(baseUrl)) {
			const response = await createRelayInferenceFetch(baseUrl, apiKey ?? "")(`${baseUrl}/models`, {
				signal: AbortSignal.timeout(15000),
			})
			if (!response.ok) return StringArray.create({ values: [] })
			const payload = (await response.json()) as { data?: { id: string }[] }
			return StringArray.create({ values: [...new Set(payload.data?.map((model) => model.id) ?? [])] })
		}
		if (apiKey) normalizeRelayKey(baseUrl, apiKey)
		const config: AxiosRequestConfig = {
			headers: {
				...(providerConfig.headers ?? {}),
				...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
			},
		}

		const response = await axios.get(`${baseUrl}/models`, { ...config, ...getAxiosSettings() })
		const modelsArray = response.data?.data?.map((model: any) => model.id) || []
		const models = [...new Set<string>(modelsArray)]

		return StringArray.create({ values: models })
	} catch (error) {
		Logger.error("Error fetching OpenAI models:", error)
		return StringArray.create({ values: [] })
	}
}
