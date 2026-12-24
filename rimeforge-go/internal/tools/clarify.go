package tools

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"rimeforge-go/internal/llm"
)

// Question is a clarifying question the agent poses to the user, with
// optional quick-pick options. The clarify tool pauses the tool loop until
// the user answers (delivered by the host via the registered Ask function).
type Question struct {
	Question string   `json:"question"`
	Options  []string `json:"options,omitempty"`
}

// AskFn answers a clarifying question. Hosts implement this by surfacing the
// question in the UI (GUI card, TUI prompt, relay) and returning the reply.
// Returning an empty string means "no answer yet"; the tool reports that back
// to the model.
type AskFn func(ctx context.Context, q Question) (string, error)

// RegisterClarify adds the clarify tool. When ask is nil the tool is still
// registered but reports that no interactive user is available.
func RegisterClarify(r *Registry, ask AskFn) {
	r.Add(Tool{
		Def: llm.ToolDef{
			Name: "clarify",
			Description: "Ask the user a single clarifying question and wait for their answer. " +
				"Use it when the request is ambiguous and the decision materially changes the work. " +
				"Provide up to 5 short options when the answer is a choice. Do not use it for trivial details.",
			Parameters: json.RawMessage(`{
  "type": "object",
  "properties": {
    "question": {"type": "string", "description": "The single question to ask"},
    "options": {
      "type": "array",
      "items": {"type": "string"},
      "description": "Optional 2-5 short answer choices"
    }
  },
  "required": ["question"]
}`),
		},
		Invoke: func(ctx context.Context, args json.RawMessage) (string, error) {
			var a struct {
				Question string   `json:"question"`
				Options  []string `json:"options"`
			}
			if err := DecodeArgs(args, &a); err != nil {
				return "", err
			}
			if strings.TrimSpace(a.Question) == "" {
				return "", fmt.Errorf("clarify: empty question")
			}
			if ask == nil {
				return "No interactive user is available. Proceed with your best judgment and state the assumption you are making.", nil
			}
			ans, err := ask(ctx, Question{Question: a.Question, Options: a.Options})
			if err != nil {
				return "User did not answer (" + err.Error() + "). Proceed with your best judgment and state the assumption.", nil
			}
			if strings.TrimSpace(ans) == "" {
				return "The user did not provide an answer. Proceed with your best judgment and state the assumption you are making.", nil
			}
			return "User replied: " + ans, nil
		},
	})
}
