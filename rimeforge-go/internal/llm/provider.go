// Package llm provides streaming chat-completion providers.
package llm

// NewProvider builds a Provider for the given provider ID.
// OpenAI-compatible providers (openai, openrouter, ollama, ...) share the
// OpenAIProvider; everything else falls back to it too.
func NewProvider(providerID, baseURL, apiKey string) Provider {
	switch providerID {
	case "anthropic":
		return &AnthropicProvider{BaseURL: baseURL, APIKey: apiKey}
	default:
		id := providerID
		if id == "" {
			id = "openai"
		}
		return &OpenAIProvider{ProviderID: id, BaseURL: baseURL, APIKey: apiKey}
	}
}
