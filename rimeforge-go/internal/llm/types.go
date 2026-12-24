package llm

import (
	"context"
	"encoding/json"
	"errors"
)

// Role is a chat message role.
type Role string

const (
	RoleUser      Role = "user"
	RoleAssistant Role = "assistant"
	RoleSystem    Role = "system"
)

// ToolCall is a tool call requested by the model.
type ToolCall struct {
	ID   string
	Name string
	Args json.RawMessage // JSON object of arguments
}

// ToolResult is the result of executing a tool call.
type ToolResult struct {
	ToolCallID string
	Name       string
	Output     string
	IsError    bool
}

// Message is one chat message. Assistant messages may carry tool calls the
// model wants executed; user messages may carry tool results.
type Message struct {
	Role        Role
	Text        string
	ToolCalls   []ToolCall
	ToolResults []ToolResult
}

// ToolDef describes a tool the model may call (JSON-Schema parameters).
type ToolDef struct {
	Name        string
	Description string
	Parameters  json.RawMessage // JSON schema object
}

// Usage reports token usage for a completion.
type Usage struct {
	InputTokens  int
	OutputTokens int
}

// EventKind classifies a stream event.
type EventKind int

const (
	EventTextDelta EventKind = iota
	EventUsage
	EventDone
	EventError
)

// StreamEvent is emitted while a completion streams. TextDelta carries an
// incremental text chunk; Done carries the final text, tool calls and usage.
type StreamEvent struct {
	Kind      EventKind
	Text      string // text delta / full text on Done
	ToolCalls []ToolCall
	Usage     Usage
	Err       error
}

// StreamRequest is the input to Provider.Stream.
type StreamRequest struct {
	Model       string
	MaxTokens   int
	Temperature *float64
	System      string
	Messages    []Message
	Tools       []ToolDef
}

// Provider streams chat completions.
type Provider interface {
	ID() string
	Stream(ctx context.Context, req StreamRequest, events chan<- StreamEvent)
}

// ErrNoAPIKey is returned when no API key can be resolved.
var ErrNoAPIKey = errors.New("no API key configured")

// FinishStream closes an event channel after emitting Done or Error.
func FinishStream(events chan<- StreamEvent, full string, calls []ToolCall, usage Usage, err error) {
	if err != nil {
		select {
		case events <- StreamEvent{Kind: EventError, Err: err}:
		default:
		}
	} else {
		select {
		case events <- StreamEvent{Kind: EventDone, Text: full, ToolCalls: calls, Usage: usage}:
		default:
		}
	}
	close(events)
}

// DefaultModel returns a sensible default model id for a provider.
func DefaultModel(providerID string) string {
	switch providerID {
	case "anthropic":
		return "claude-sonnet-4-5"
	case "openrouter":
		return "openrouter/auto"
	case "openai":
		return "gpt-4o"
	case "ollama":
		return "llama3.1"
	default:
		return "gpt-4o"
	}
}

// FormatArgs renders tool call arguments compactly for display.
func FormatArgs(raw json.RawMessage, max int) string {
	s := string(raw)
	if len(s) <= max {
		return s
	}
	return s[:max] + "…"
}

var _ = errors.New
