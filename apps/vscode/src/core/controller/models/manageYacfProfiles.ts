import { createRelayInferenceFetch, isRelayInferenceUrl, relayDiscoveryDiagnostic } from "@/sdk/relay-inference"
// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { randomUUID } from "node:crypto"
import type { YacfProfileRequest } from "@shared/proto/rimeforge/models"
import { YacfProfileResponse } from "@shared/proto/rimeforge/models"
import axios from "axios"
import { parseProviderId } from "@/sdk/model-catalog/provider-id"
import { createProviderConfigStore } from "@/sdk/model-catalog/store"
import {
	discoveryCredentials,
	normalizeYacfReasoningEffort,
	parseDiscoveredModels,
	redactYacfProfile,
	validateYacfProfile,
	type YacfStoredProfile,
	yacfReasoningPatch,
} from "@/sdk/yacf-profile-policy"
import { normalizeYacfReasoningStyle } from "@/sdk/yacf-reasoning-style"
import { getAxiosSettings } from "@/shared/net"
import type { Controller } from ".."

interface ProfileData {
	activeId: string
	profiles: YacfStoredProfile[]
}
// Serializes all profile RPCs within an extension host.
let queue: Promise<unknown> = Promise.resolve()
const providerId = parseProviderId("openai")

async function readData(controller: Controller): Promise<ProfileData> {
	const raw = controller.stateManager.getYacfProfileData()
	if (raw) {
		const value = JSON.parse(raw) as ProfileData
		if (!Array.isArray(value.profiles) || typeof value.activeId !== "string") throw new Error("Invalid API profile store.")
		return value
	}
	// Migrate the current custom API once, without replacing it.
	const store = controller.getProviderConfigStore()
	const current = store.read(providerId)
	const selection = store.readSelection(providerId, "act") ?? store.readSelection(providerId, "plan")
	if (current.baseUrl && current.apiKey && selection?.modelId) {
		const contextWindow = selection.modelInfo.contextWindow || 128000
		const maxTokens = selection.modelInfo.maxTokens
		try {
			const profile = validateYacfProfile(
				{
					id: randomUUID(),
					name: "Existing API",
					baseUrl: current.baseUrl,
					modelId: selection.modelId,
					contextWindow,
					maxTokens: maxTokens && maxTokens > 0 ? maxTokens : Math.min(8192, contextWindow - 513),
					supportsVision: selection.modelInfo.supportsImages ?? false,
					reasoningEffort: current.reasoningEffort,
				},
				current.apiKey,
			)
			const data = { activeId: profile.id, profiles: [profile] }
			await controller.stateManager.setYacfProfileData(JSON.stringify(data))
			return data
		} catch {
			// Incomplete legacy settings must be corrected explicitly.
		}
	}
	return { activeId: "", profiles: [] }
}

async function activate(controller: Controller, profile: YacfStoredProfile): Promise<void> {
	// Explicit user selection can change the API within an existing chat.
	// The session rebuild scheduler preserves history and waits for outstanding turns.
	const state = controller.stateManager
	const store = createProviderConfigStore()
	// Use an unsubscribed store to avoid model-only hot swapping in the middle
	// of the endpoint/credential update. Explicitly replace old credentials
	// and endpoint-specific headers instead of inheriting them.
	// Reasoning patches merge fields. Clear the old profile's budget and effort first.
	store.write(providerId, { reasoning: null })
	store.write(providerId, {
		baseUrl: profile.baseUrl,
		apiKey: profile.apiKey,
		headers: {},
		auth: null,
		reasoning: yacfReasoningPatch(profile.reasoningEffort),
		apiLine: null,
		extras: { yacfReasoningStyle: profile.reasoningStyle },
	})
	state.setGlobalStateBatch({
		planModeApiProvider: "openai",
		actModeApiProvider: "openai",
		azureIdentity: false,
		azureApiVersion: undefined,
	})
	const selection = {
		providerId,
		modelId: profile.modelId,
		overrides: {
			contextWindow: profile.contextWindow,
			maxTokens: profile.maxTokens,
			maxInputTokens: profile.contextWindow - profile.maxTokens,
			supportsVision: profile.supportsVision,
			...(profile.reasoningEffort !== "default" ? { supportsReasoning: true } : {}),
		},
	}
	store.commitSelection(providerId, "plan", selection)
	store.commitSelection(providerId, "act", selection)
	await state.flushPendingState()
	// Both profiles may be OpenAI-compatible, so provider-name comparison alone
	// does not detect endpoint, model, credential or context-limit changes.
	controller.handleYacfReasoningChanged()
	await controller.postStateToWebview()
}

async function manage(controller: Controller, request: YacfProfileRequest): Promise<YacfProfileResponse> {
	const data = await readData(controller)
	if (request.action === "discover") {
		if (!request.profile) throw new Error("API endpoint required.")
		const old = data.profiles.find((p) => p.id === request.profile?.id)
		const { baseUrl, apiKey } = discoveryCredentials(request.profile.baseUrl, request.apiKey, old)
		let modelIds: string[]
		let relayStatus: number | undefined
		try {
			if (isRelayInferenceUrl(baseUrl)) {
				const response = await createRelayInferenceFetch(baseUrl, apiKey)(`${baseUrl}/models`, {
					signal: AbortSignal.timeout(15000),
				})
				if (!response.ok) {
					relayStatus = response.status
					throw new Error("Relay discovery rejected")
				}
				modelIds = parseDiscoveredModels(await response.json())
			} else {
				const response = await axios.get(`${baseUrl}/models`, {
					...getAxiosSettings(),
					headers: { Accept: "application/json", ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
					timeout: 10000,
					maxRedirects: 0,
					maxContentLength: 2 * 1024 * 1024,
				})
				modelIds = parseDiscoveredModels(response.data)
			}
		} catch (error) {
			if (isRelayInferenceUrl(baseUrl)) throw new Error(relayDiscoveryDiagnostic(error, relayStatus))
			// Do not leak request headers or credentials in Axios error messages.
			const status = axios.isAxiosError(error) ? error.response?.status : undefined
			throw new Error(
				status === 401 || status === 403
					? "Model discovery authentication failed. Check your API key."
					: status === 404
						? "Model list not found. Check the base URL, including /v1 if required."
						: status
							? `Model discovery failed (HTTP ${status}).`
							: "Could not read the server model list. Check its URL and connectivity.",
			)
		}
		return YacfProfileResponse.create({
			activeId: data.activeId,
			profiles: data.profiles.map(redactYacfProfile),
			discoveredModelIds: modelIds,
		})
	}
	if (request.action === "setReasoningEffort" || request.action === "setReasoningStyle") {
		const profile = data.profiles.find((p) => p.id === data.activeId && p.id === request.id)
		if (!profile || !request.profile) throw new Error("The active API profile changed. Refresh and try again.")
		const store = createProviderConfigStore()
		const current = store.read(providerId)
		if (
			current.baseUrl?.replace(/\/+$/, "") !== profile.baseUrl ||
			current.apiKey !== profile.apiKey ||
			store.readSelection(providerId, "act")?.modelId !== profile.modelId ||
			store.readSelection(providerId, "plan")?.modelId !== profile.modelId
		) {
			throw new Error("Active model settings no longer match the profile. Re-select it in API Configuration.")
		}
		const updated = validateYacfProfile(
			{
				...profile,
				reasoningEffort:
					request.action === "setReasoningEffort"
						? normalizeYacfReasoningEffort(request.profile.reasoningEffort)
						: profile.reasoningEffort,
				reasoningStyle:
					request.action === "setReasoningStyle"
						? normalizeYacfReasoningStyle(request.profile.reasoningStyle)
						: profile.reasoningStyle,
			},
			profile.apiKey,
		)
		// Only change reasoning configuration. Never replace endpoint, key or model
		// during a task. Rebuild at the existing safe idle boundary.
		if (request.action === "setReasoningEffort") {
			store.write(providerId, { reasoning: null })
			store.write(providerId, { reasoning: yacfReasoningPatch(updated.reasoningEffort) })
			if (updated.reasoningEffort !== "default") {
				for (const mode of ["plan", "act"] as const) {
					const selection = store.readSelection(providerId, mode)
					if (selection)
						store.commitSelection(providerId, mode, {
							providerId,
							modelId: selection.modelId,
							overrides: { ...selection.overrides, supportsReasoning: true },
						})
				}
			}
		} else {
			store.write(providerId, { extras: { ...current.extras, yacfReasoningStyle: updated.reasoningStyle } })
		}
		data.profiles = data.profiles.map((p) => (p.id === profile.id ? updated : p))
		await controller.stateManager.setYacfProfileData(JSON.stringify(data))
		await controller.stateManager.flushPendingState()
		controller.handleYacfReasoningChanged()
		await controller.postStateToWebview()
		return YacfProfileResponse.create({ activeId: data.activeId, profiles: data.profiles.map(redactYacfProfile) })
	}
	if (request.action === "save") {
		if (!request.profile) throw new Error("Profile details required.")
		const old = data.profiles.find((p) => p.id === request.profile?.id)
		if (request.profile.id && !old) throw new Error("Profile not found.")
		const profile = validateYacfProfile({ ...request.profile, id: old?.id ?? randomUUID() }, request.apiKey, old)
		if (data.profiles.some((p) => p.id !== profile.id && p.name.toLowerCase() === profile.name.toLowerCase()))
			throw new Error("Choose a unique profile name.")
		await activate(controller, profile)
		data.profiles = [...data.profiles.filter((p) => p.id !== profile.id), profile]
		data.activeId = profile.id
	} else if (request.action === "activate") {
		const profile = data.profiles.find((p) => p.id === request.id)
		if (!profile) throw new Error("Profile not found.")
		await activate(controller, validateYacfProfile(profile, profile.apiKey))
		data.activeId = profile.id
	} else if (request.action === "delete") {
		if (data.activeId === request.id) throw new Error("Select another profile before deleting the active one.")
		data.profiles = data.profiles.filter((p) => p.id !== request.id)
	} else if (request.action !== "list") {
		throw new Error("Unknown profile operation.")
	}
	if (request.action !== "list") await controller.stateManager.setYacfProfileData(JSON.stringify(data))
	return YacfProfileResponse.create({ activeId: data.activeId, profiles: data.profiles.map(redactYacfProfile) })
}

export function manageYacfProfiles(controller: Controller, request: YacfProfileRequest): Promise<YacfProfileResponse> {
	const result = queue.then(() => manage(controller, request))
	queue = result.catch(() => undefined)
	return result
}
