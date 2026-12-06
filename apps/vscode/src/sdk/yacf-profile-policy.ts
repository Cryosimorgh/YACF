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
export function validateYacfProfile(fields: YacfProfileFields, apiKey: string | undefined, old?: YacfStoredProfile): YacfStoredProfile {
	const name = fields.name.trim()
	const modelId = fields.modelId.trim()
	const baseUrl = fields.baseUrl.trim().replace(/\/+$/, "")
	if (!name || !modelId) throw new Error("Profile name and model ID are required.")
	let endpoint: URL
	try { endpoint = new URL(baseUrl) } catch { throw new Error("Enter a valid API base URL.") }
	if (!["http:", "https:"].includes(endpoint.protocol) || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
		throw new Error("Use an HTTP(S) API base URL without embedded credentials, query or fragment.")
	}
	const contextWindow = fields.contextWindow
	const maxTokens = fields.maxTokens
	if (!Number.isSafeInteger(contextWindow) || contextWindow < 1024 || contextWindow > 2147483647 ||
		!Number.isSafeInteger(maxTokens) || maxTokens < 1 || maxTokens >= contextWindow - 512) {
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
