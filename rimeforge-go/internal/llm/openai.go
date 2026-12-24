package llm

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"time"
)

// OpenAIProvider talks the OpenAI Chat Completions wire protocol. It covers
// api.openai.com, OpenRouter, Ollama, LM Studio and any compatible server
// (set BaseURL accordingly).
type OpenAIProvider struct {
	ProviderID string // "openai", "openrouter", "ollama", ...
	BaseURL  string // e.g. https://api.openai.com/v1 (no trailing slash)
	APIKey   string
	HTTP     *http.Client
	ExtraHdr map[string]string
}

func (p *OpenAIProvider) ID() string { return p.ProviderID }

func (p *OpenAIProvider) http() *http.Client {
	if p.HTTP != nil {
		return p.HTTP
	}
	return &http.Client{Timeout: 10 * time.Minute}
}

type oaToolDef struct {
	Type     string `json:"type"`
	Function struct {
		Name        string          `json:"name"`
		Description string          `json:"description"`
		Parameters  json.RawMessage `json:"parameters"`
	} `json:"function"`
}

type oaMessage struct {
	Role       string `json:"role"`
	Content    any    `json:"content,omitempty"`
	ToolCalls  []oaToolCall `json:"tool_calls,omitempty"`
	ToolCallID string `json:"tool_call_id,omitempty"`
	Name       string `json:"name,omitempty"`
}

type oaToolCall struct {
	Index    int    `json:"index"`
	ID       string `json:"id"`
	Type     string `json:"type"`
	Function struct {
		Name      string `json:"name"`
		Arguments string `json:"arguments"`
	} `json:"function"`
}

type oaRequest struct {
	Model         string      `json:"model"`
	MaxTokens     int         `json:"max_tokens"`
	Temperature   *float64    `json:"temperature,omitempty"`
	Messages      []oaMessage `json:"messages"`
	Tools         []oaToolDef `json:"tools,omitempty"`
	Stream        bool        `json:"stream"`
	StreamOptions struct {
		IncludeUsage bool `json:"include_usage"`
	} `json:"stream_options"`
}

type oaStreamLine struct {
	Choices []struct {
		Delta struct {
			Role      string       `json:"role"`
			Content   string       `json:"content"`
			ToolCalls []oaToolCall `json:"tool_calls"`
		} `json:"delta"`
		FinishReason string `json:"finish_reason"`
	} `json:"choices"`
	Usage struct {
		PromptTokens     int `json:"prompt_tokens"`
		CompletionTokens int `json:"completion_tokens"`
	} `json:"usage"`
	Error *struct {
		Message string `json:"message"`
		Type    string `json:"type"`
	} `json:"error"`
}

// Stream sends a chat completion request and forwards deltas.
func (p *OpenAIProvider) Stream(ctx context.Context, req StreamRequest, events chan<- StreamEvent) {
	go p.stream(ctx, req, events)
}

// ListModels fetches the provider's model catalog (GET /models). Works for
// OpenAI-compatible endpoints (OpenAI, OpenRouter, Ollama, LM Studio).
// Endpoints without a catalog return an empty slice, not an error.
func (p *OpenAIProvider) ListModels(ctx context.Context) ([]string, error) {
	u := strings.TrimSuffix(p.BaseURL, "/") + "/models"
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", "application/json")
	if p.APIKey != "" {
		req.Header.Set("Authorization", "Bearer "+p.APIKey)
	}
	resp, err := p.http().Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		return nil, nil
	}
	var body struct {
		Data []struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&body); err != nil {
		return nil, err
	}
	out := make([]string, 0, len(body.Data))
	for _, m := range body.Data {
		out = append(out, m.ID)
	}
	return out, nil
}

func (p *OpenAIProvider) stream(ctx context.Context, req StreamRequest, events chan<- StreamEvent) {
	body := oaRequest{Model: req.Model, MaxTokens: req.MaxTokens, Temperature: req.Temperature, Stream: true}
	body.StreamOptions.IncludeUsage = true
	if body.MaxTokens == 0 {
		body.MaxTokens = 8192
	}
	if req.System != "" {
		body.Messages = append(body.Messages, oaMessage{Role: "system", Content: req.System})
	}
	for _, m := range req.Messages {
		am, err := convertMessage(m)
		if err != nil {
			FinishStream(events, "", nil, Usage{}, err)
			return
		}
		body.Messages = append(body.Messages, am...)
	}
	for _, t := range req.Tools {
		d := oaToolDef{Type: "function"}
		d.Function.Name = t.Name
		d.Function.Description = t.Description
		d.Function.Parameters = t.Parameters
		body.Tools = append(body.Tools, d)
	}

	payload, _ := json.Marshal(body)
	if os.Getenv("RIMEFORGE_DEBUG_HTTP") != "" {
		os.Stderr.Write(append(payload, '\n'))
	}
	url := strings.TrimSuffix(p.BaseURL, "/") + "/chat/completions"
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(payload))
	if err != nil {
		FinishStream(events, "", nil, Usage{}, err)
		return
	}
	httpReq.Header.Set("Content-Type", "application/json")
	if p.APIKey != "" {
		httpReq.Header.Set("Authorization", "Bearer "+p.APIKey)
	}
	for k, v := range p.ExtraHdr {
		httpReq.Header.Set(k, v)
	}

	resp, err := p.http().Do(httpReq)
	if err != nil {
		FinishStream(events, "", nil, Usage{}, err)
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		b, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		FinishStream(events, "", nil, Usage{}, fmt.Errorf("%s: %s: %s", p.ProviderID, resp.Status, strings.TrimSpace(string(b))))
		return
	}

	// Accumulate tool calls by stream index.
	pending := map[int]*ToolCall{}
	var order []int
	var fullText strings.Builder
	var usage Usage

	sc := bufio.NewScanner(resp.Body)
	sc.Buffer(make([]byte, 0, 64*1024), 4*1024*1024)
	for sc.Scan() {
		line := sc.Text()
		if !strings.HasPrefix(line, "data:") {
			continue
		}
		data := strings.TrimSpace(strings.TrimPrefix(line, "data:"))
		if data == "[DONE]" {
			break
		}
		var sl oaStreamLine
		if err := json.Unmarshal([]byte(data), &sl); err != nil {
			continue
		}
		if sl.Error != nil {
			FinishStream(events, "", nil, usage, fmt.Errorf("%s: %s", p.ProviderID, sl.Error.Message))
			return
		}
		if sl.Usage.PromptTokens > 0 || sl.Usage.CompletionTokens > 0 {
			usage = Usage{InputTokens: sl.Usage.PromptTokens, OutputTokens: sl.Usage.CompletionTokens}
		}
		if len(sl.Choices) == 0 {
			continue
		}
		delta := sl.Choices[0].Delta
		if delta.Content != "" {
			fullText.WriteString(delta.Content)
			select {
			case events <- StreamEvent{Kind: EventTextDelta, Text: delta.Content}:
			case <-ctx.Done():
				FinishStream(events, fullText.String(), nil, usage, ctx.Err())
				return
			}
		}
		for _, tc := range delta.ToolCalls {
			if pending[tc.Index] == nil {
				pending[tc.Index] = &ToolCall{ID: tc.ID, Name: tc.Function.Name}
				order = append(order, tc.Index)
			}
			if tc.ID != "" {
				pending[tc.Index].ID = tc.ID
			}
			if tc.Function.Name != "" {
				pending[tc.Index].Name = tc.Function.Name
			}
			if tc.Function.Arguments != "" {
				pending[tc.Index].Args = append(pending[tc.Index].Args, tc.Function.Arguments...)
			}
		}
	}
	if err := sc.Err(); err != nil && ctx.Err() == nil {
		FinishStream(events, "", nil, usage, err)
		return
	}

	var calls []ToolCall
	for _, i := range order {
		c := *pending[i]
		if len(c.Args) > 0 && !json.Valid(c.Args) {
			c.Args = json.RawMessage("{}")
		}
		calls = append(calls, c)
	}
	if ctx.Err() != nil {
		FinishStream(events, fullText.String(), calls, usage, ctx.Err())
		return
	}
	FinishStream(events, fullText.String(), calls, usage, nil)
}

// convertMessage converts our Message into OpenAI wire messages.
func convertMessage(m Message) ([]oaMessage, error) {
	switch m.Role {
	case RoleAssistant:
		if len(m.ToolCalls) > 0 {
			var out []oaMessage
			if m.Text != "" {
				out = append(out, oaMessage{Role: "assistant", Content: m.Text})
			}
			for _, tc := range m.ToolCalls {
				args := string(tc.Args)
				if args == "" {
					args = "{}"
				}
				var am oaMessage
				am.Role = "assistant"
				t := oaToolCall{ID: tc.ID, Type: "function"}
				t.Function.Name = tc.Name
				t.Function.Arguments = args
				am.ToolCalls = append(am.ToolCalls, t)
				out = append(out, am)
			}
			return out, nil
		}
		return []oaMessage{{Role: "assistant", Content: m.Text}}, nil
	case RoleUser:
		if len(m.ToolResults) > 0 {
			var out []oaMessage
			for _, tr := range m.ToolResults {
				out = append(out, oaMessage{Role: "tool", ToolCallID: tr.ToolCallID, Name: tr.Name, Content: tr.Output})
			}
			if m.Text != "" {
				out = append(out, oaMessage{Role: "user", Content: m.Text})
			}
			return out, nil
		}
		return []oaMessage{{Role: "user", Content: m.Text}}, nil
	case RoleSystem:
		return []oaMessage{{Role: "system", Content: m.Text}}, nil
	default:
		return nil, fmt.Errorf("unknown role %q", m.Role)
	}
}


