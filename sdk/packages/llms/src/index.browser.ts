// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
/** @deprecated Import from `@rimeforge/shared`; kept for compatibility. */
export {
	ANTHROPIC_DEFAULT_MODEL_ID,
	type ProviderLocalCli,
	resolveProviderLocalCli,
} from "@rimeforge/shared/browser";
export type {
	GetModelsForProviderOptions,
	ModelCollection,
	ModelIdAliasRule,
	ModelInfo,
	ModelInfo as CatalogModelInfo,
	ProviderCapability as CatalogProviderCapability,
	ProviderInfo,
	ProviderModelFilter,
} from "./models";
export {
	CODEX_EFFECTIVE_CONTEXT_WINDOW_PERCENT,
	filterImageOutputModels,
	filterOpenAICodexModels,
	getAllProviders,
	GENERATED_RIMEFORGE_RECOMMENDED_MODELS,
	getGeneratedModelsForProvider,
	getModelOverridesForProvider,
	getModelsForProvider,
	getProvider,
	getProviderCollection,
	getProviderCollectionSync,
	getProviderIds,
	hasProvider,
	isCanonicalModelIdForAliasRules,
	MODEL_COLLECTIONS_BY_PROVIDER_ID,
	preferCanonicalModelIds,
	registerModel,
	registerProvider,
	resetRegistry,
	unregisterProvider,
	VERCEL_OPENROUTER_MODEL_ID_ALIAS_RULES,
} from "./models";
export {
	type ProviderUsageCostDisplay,
	resolveProviderUsageCostDisplay,
	shouldShowProviderUsageCost,
} from "./providers/billing";
export { toGatewayModelCapabilities } from "./providers/model-capabilities";
export {
	BUILTIN_MODEL_OPERATION_CAPABILITIES,
	builtinProviderSupportsModelOperation,
	providerManifestSupportsModelOperation,
	resolveModelOperation,
} from "./providers/model-operations";
export {
	type ModelToolSupportInput,
	providerManifestSupportsModelTool,
	providerOffersModelTool,
	supportsModelTool,
} from "./providers/model-tools";
export {
	type OpenAICodexRequestHeaderContext,
	type ProviderRequestHeaderClientContext,
	type ProviderRequestHeaderLayers,
	type ResolveProviderRequestHeadersInput,
	resolveProviderRequestHeaders,
} from "./providers/request-headers";
export type {
	ProviderCapability,
	ProviderId,
} from "./providers.browser";
export { buildRimeforgeClientHeaders } from "./providers/rimeforge-client-headers";
export {
	RimeforgeFreeModelLimitError,
	RimeforgeNotSubscribedError,
	RimeforgeOrgIndividualInferenceSubscriptionError,
	RimeforgePassLimitError,
	extractRimeforgeFreeModelLimitResetTime,
	extractRimeforgePassLimitMessage,
	getRimeforgeNotSubscribedMessage,
	getRimeforgeOrgIndividualInferenceSubscriptionMessage,
	getRimeforgePassSubscriptionUrl,
	isRimeforgeFreeModelLimitError,
	isRimeforgeFreeModelLimitMessage,
	isRimeforgeModelNotFoundMessage,
	isRimeforgeNotSubscribedError,
	isRimeforgeNotSubscribedMessage,
	isRimeforgeOrgIndividualInferenceSubscriptionError,
	isRimeforgeOrgIndividualInferenceSubscriptionMessage,
	isRimeforgePassLimitError,
	isRimeforgePassLimitMessage,
	normalizeProviderId,
} from "./providers.browser";
