// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
/**
 * Fallback default model for the Rimeforge provider. The `rimeforge` provider manifest
 * in `@rimeforge/llms` prefers the first entry of the Rimeforge recommended-models list
 * and falls back to this id when that list is empty.
 */
export const RIMEFORGE_DEFAULT_MODEL_ID = "anthropic/claude-sonnet-5.5";

/**
 * The same default model expressed in Anthropic's first-party id format.
 *
 * Gateways (Rimeforge, OpenRouter) address Anthropic models with a namespaced,
 * dotted id (`anthropic/claude-sonnet-5.5`); Anthropic's own API uses a bare,
 * dash-separated id (`claude-sonnet-5-5`). Derive it from
 * {@link RIMEFORGE_DEFAULT_MODEL_ID} so the two can never drift apart.
 */
export const ANTHROPIC_DEFAULT_MODEL_ID = RIMEFORGE_DEFAULT_MODEL_ID.replace(
	/^anthropic\//,
	"",
).replaceAll(".", "-");
