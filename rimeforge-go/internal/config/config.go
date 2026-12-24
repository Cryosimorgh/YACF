// Package config loads RimeForge Go settings from ~/.rimeforge-go/config.json
// and resolves API keys from environment, config file, or the legacy
// ~/.rimeforge/data/secrets.json store.
package config

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
)

// Config is the on-disk shape of ~/.rimeforge-go/config.json.
type Config struct {
	Provider  string   `json:"provider"`          // openai | openrouter | anthropic | ollama
	Model     string   `json:"model"`
	BaseURL   string   `json:"baseUrl,omitempty"` // provider endpoint override
	APIKey    string   `json:"apiKey,omitempty"`  // direct key (config-file source)
	APIKeyEnv string   `json:"apiKeyEnv,omitempty"`
	WorkDir   string   `json:"workDir,omitempty"` // default working directory
	MaxTokens int      `json:"maxTokens,omitempty"`
	// RelayURL is the WebSocket URL of the RimeForge relay server
	// (ws://127.0.0.1:PORT/hub). Empty = relay disabled.
	RelayURL string `json:"relayUrl,omitempty"`
	// Tools is the list of enabled tool names. Empty = all tools enabled.
	Tools []string `json:"tools,omitempty"`
	// DefaultMode is the session mode new sessions start in ("plan" | "act").
	DefaultMode string `json:"defaultMode,omitempty"`
}

// KeySource reports where a resolved API key came from.
type KeySource string

const (
	SourceNone   KeySource = ""
	SourceEnv    KeySource = "environment variable"
	SourceConfig KeySource = "~/.rimeforge-go/config.json"
	SourceLegacy KeySource = "~/.rimeforge/data/secrets.json"
	SourceLocal  KeySource = "local server (no key needed)"
)

// Resolved is a fully resolved provider configuration.
type Resolved struct {
	ProviderID string
	Model      string
	BaseURL    string
	APIKey     string
	KeySource  KeySource
	MaxTokens  int
}

// DefaultProviderBaseURL returns the default endpoint for a provider.
func DefaultProviderBaseURL(provider string) string {
	switch provider {
	case "openai":
		return "https://api.openai.com/v1"
	case "openrouter":
		return "https://openrouter.ai/api/v1"
	case "ollama":
		return "http://localhost:11434/v1"
	case "anthropic":
		return "https://api.anthropic.com"
	default:
		return ""
	}
}

// EnvForProvider is the conventional env var holding a provider's key.
func EnvForProvider(provider string) string {
	switch provider {
	case "openai":
		return "OPENAI_API_KEY"
	case "openrouter":
		return "OPENROUTER_API_KEY"
	case "anthropic":
		return "ANTHROPIC_API_KEY"
	default:
		return strings.ToUpper(provider) + "_API_KEY"
	}
}

// Dir returns the RimeForge Go config directory (~/.rimeforge-go).
func Dir() (string, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}
	d := filepath.Join(home, ".rimeforge-go")
	if err := os.MkdirAll(d, 0o755); err != nil {
		return "", err
	}
	return d, nil
}

// ConfigPath is the full path to the config file.
func ConfigPath() string {
	d, err := Dir()
	if err != nil {
		return ""
	}
	return filepath.Join(d, "config.json")
}

// LegacySecretsPath is ~/.rimeforge/data/secrets.json (shared TS app store).
func LegacySecretsPath() string {
	home, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	return filepath.Join(home, ".rimeforge", "data", "secrets.json")
}

// Load reads the config file if present and applies defaults.
func Load() *Config {
	c := &Config{Provider: "openai"}
	if b, err := os.ReadFile(ConfigPath()); err == nil {
		_ = json.Unmarshal(b, c)
	}
	return c
}

// Save writes the config file.
func (c *Config) Save() error {
	d, err := Dir()
	if err != nil {
		return err
	}
	b, err := json.MarshalIndent(c, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(d, "config.json"), b, 0o600)
}

// ProviderIDs lists supported providers in fallback order.
var ProviderIDs = []string{"openai", "openrouter", "anthropic", "ollama"}

func legacyKeys(provider string) []string {
	switch provider {
	case "openai":
		return []string{"openAiApiKey"}
	case "anthropic":
		return []string{"anthropicApiKey"}
	case "openrouter":
		return []string{"openRouterApiKey", "openrouterApiKey"}
	default:
		return []string{provider + "ApiKey"}
	}
}

// legacyKey looks up a key in ~/.rimeforge/data/secrets.json.
func legacyKey(provider string) (string, bool) {
	b, err := os.ReadFile(LegacySecretsPath())
	if err != nil {
		return "", false
	}
	var m map[string]any
	if err := json.Unmarshal(b, &m); err != nil {
		return "", false
	}
	for _, k := range legacyKeys(provider) {
		if v, ok := m[k].(string); ok && v != "" {
			return v, true
		}
	}
	return "", false
}

// Resolve turns a Config into a ready-to-use provider configuration.
// Key resolution order: env var → config file → legacy secrets.json →
// local server (no key required).
func (c *Config) Resolve() Resolved {
	provider := c.Provider
	if provider == "" {
		provider = "openai"
	}
	base := c.BaseURL
	if base == "" {
		base = DefaultProviderBaseURL(provider)
	}
	model := c.Model
	if model == "" {
		model = DefaultModel(provider)
	}
	maxTokens := c.MaxTokens
	if maxTokens <= 0 {
		maxTokens = 8192
	}

	r := Resolved{ProviderID: provider, Model: model, BaseURL: base, MaxTokens: maxTokens}

	envVar := c.APIKeyEnv
	if envVar == "" {
		envVar = EnvForProvider(provider)
	}
	if v := strings.TrimSpace(os.Getenv(envVar)); v != "" {
		r.APIKey = v
		r.KeySource = SourceEnv
	} else if c.APIKey != "" {
		r.APIKey = c.APIKey
		r.KeySource = SourceConfig
	} else if IsLocalBase(base) {
		r.KeySource = SourceLocal
	} else if v, ok := legacyKey(provider); ok {
		r.APIKey = v
		r.KeySource = SourceLegacy
	}

	return r
}

// DefaultModel returns a sensible default model id for a provider.
func DefaultModel(provider string) string {
	switch provider {
	case "anthropic":
		return "claude-sonnet-4-5"
	case "openrouter":
		return "openrouter/auto"
	case "ollama":
		return "llama3.1"
	default:
		return "gpt-4o"
	}
}

// IsLocalBase reports whether a base URL points at a local server.
func IsLocalBase(base string) bool {
	return strings.Contains(base, "localhost") ||
		strings.Contains(base, "127.0.0.1") ||
		strings.HasPrefix(base, "http://")
}

// IsReady reports whether a key (or local server) is available.
func (r Resolved) IsReady() bool {
	return r.APIKey != "" || r.KeySource == SourceLocal
}

// WorkDir returns the effective working directory for tools.
func (c *Config) EffectiveWorkDir() string {
	if c.WorkDir != "" {
		return c.WorkDir
	}
	if wd, err := os.Getwd(); err == nil {
		return wd
	}
	return "."
}
