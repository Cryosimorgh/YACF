/** Validate a complete profile before touching the live provider. */
export interface YacfProfileFields {
	id: string
	name: string
	baseUrl: string
	modelId: string
	contextWindow: number
	maxTokens: number
	supportsVision: boolean
}
export interface YacfStoredProfile extends YacfProfileFields {
	apiKey: string
}
export function validateYacfProfile(
	fields: YacfProfileFields,
	apiKey: string | undefined,
	old?: YacfStoredProfile,
): YacfStoredProfile {
	const name = fields.name.trim()
	const modelId = fields.modelId.trim()
	const baseUrl = fields.baseUrl.trim().replace(/\/+$/, "")
	if (!name || !modelId) throw new Error("Profile name and model ID are required.")
	validateDiscoveryEndpoint(baseUrl)
	const contextWindow = fields.contextWindow
	const maxTokens = fields.maxTokens
	if (
		!Number.isSafeInteger(contextWindow) ||
		contextWindow < 1024 ||
		contextWindow > 2147483647 ||
		!Number.isSafeInteger(maxTokens) ||
		maxTokens < 1 ||
		maxTokens >= contextWindow - 512
	) {
		throw new Error("Context window must be at least 1024 tokens; output limit must leave over 512 input tokens.")
	}
	// Never reuse a saved key when the user changes its destination.
	const key = apiKey?.trim() || (old?.baseUrl === baseUrl ? old.apiKey : "")
	if (!key) throw new Error("Enter this server's API key (or a dummy key for a server that accepts one).")
	return { id: fields.id, name, baseUrl, modelId, contextWindow, maxTokens, supportsVision: fields.supportsVision, apiKey: key }
}
export function redactYacfProfile(profile: YacfStoredProfile) {
	const { apiKey, ...fields } = profile
	return { ...fields, hasApiKey: !!apiKey }
}

/** Discovery must not edit the live provider or reuse another server's key. */
export function validateDiscoveryEndpoint(raw: string): string {
	const baseUrl = raw.trim().replace(/\/+$/, "")
	let endpoint: URL
	try {
		endpoint = new URL(baseUrl)
	} catch {
		throw new Error("Enter a valid API base URL.")
	}
	if (
		!["http:", "https:"].includes(endpoint.protocol) ||
		endpoint.username ||
		endpoint.password ||
		endpoint.search ||
		endpoint.hash
	) {
		throw new Error("Use an HTTP(S) API base URL without embedded credentials, query or fragment.")
	}
	return baseUrl
}
export function discoveryCredentials(rawUrl: string, explicitKey?: string, saved?: YacfStoredProfile) {
	const baseUrl = validateDiscoveryEndpoint(rawUrl)
	const apiKey = explicitKey?.trim() || (saved?.baseUrl === baseUrl ? saved.apiKey : "")
	return { baseUrl, apiKey }
}
export function parseDiscoveredModels(payload: unknown): string[] {
	if (!payload || typeof payload !== "object" || !("data" in payload) || !Array.isArray(payload.data)) {
		throw new Error("Server did not return an OpenAI-compatible model list.")
	}
	return [
		...new Set<string>(
			payload.data.flatMap((entry: unknown) => {
				if (!entry || typeof entry !== "object" || !("id" in entry) || typeof entry.id !== "string") return []
				const id = entry.id.trim()
				return id ? [id] : []
			}),
		),
	].sort((a, b) => a.localeCompare(b))
}
