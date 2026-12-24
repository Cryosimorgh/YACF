package llm

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

// AnthropicProvider talks the Anthropic Messages API (SSE streaming).
type AnthropicProvider struct {
	BaseURL  string // default https://api.anthropic.com
	APIKey   string
	HTTP     *http.Client
	ExtraHdr map[string]string
}

func (p *AnthropicProvider) ID() string { return "anthropic" }

func (p *AnthropicProvider) http() *http.Client {
	if p.HTTP != nil {
		return p.HTTP
	}
	return &http.Client{Timeout: 10 * time.Minute}
}

func (p *AnthropicProvider) base() string {
	if p.BaseURL == "" {
		return "https://api.anthropic.com"
	}
	return strings.TrimSuffix(p.BaseURL, "/")
}

type antContentBlock struct {
	Type      string          `json:"type"`
	Text      string          `json:"text,omitempty"`
	ID        string          `json:"id,omitempty"`
	Name      string          `json:"name,omitempty"`
	Input     json.RawMessage `json:"input,omitempty"`
	ToolUseID string          `json:"tool_use_id,omitempty"`
	Content   string          `json:"content,omitempty"`
	IsError   bool            `json:"is_error,omitempty"`
}

type antRequest struct {
	Model      string   `json:"model"`
	MaxTokens  int      `json:"max_tokens"`
	System     string   `json:"system,omitempty"`
	Messages   []antMsg `json:"messages"`
	Tools []struct {
		Name        string          `json:"name"`
		Description string          `json:"description"`
		Parameters  json.RawMessage `json:"input_schema"`
	} `json:"tools,omitempty"`
	Stream bool `json:"stream"`
}

type antStreamEvent struct {
	Type string `json:"type"`
	Message struct {
		Usage struct {
			InputTokens              int `json:"input_tokens"`
			OutputTokens             int `json:"output_tokens"`
			CacheReadInputTokens     int `json:"cache_read_input_tokens"`
			CacheCreationInputTokens int `json:"cache_creation_input_tokens"`
		} `json:"usage"`
	} `json:"message"`
	Usage struct {
		OutputTokens int `json:"output_tokens"`
	} `json:"usage"`
	Index int `json:"index"`
	ContentBlock struct {
		Type  string          `json:"type"`
		ID    string          `json:"id"`
		Name  string          `json:"name"`
		Text  string          `json:"text"`
		Input json.RawMessage `json:"input"`
	} `json:"content_block"`
	Delta struct {
		Type        string `json:"type"`
		Text        string `json:"text"`
		PartialJSON string `json:"partial_json"`
	} `json:"delta"`
	Error *struct {
		Type    string `json:"type"`
		Message string `json:"message"`
	} `json:"error"`
}

// Stream sends a Messages API request and forwards deltas.
func (p *AnthropicProvider) Stream(ctx context.Context, req StreamRequest, events chan<- StreamEvent) {
	go p.stream(ctx, req, events)
}

func (p *AnthropicProvider) stream(ctx context.Context, req StreamRequest, events chan<- StreamEvent) {
	body := antRequest{Model: req.Model, MaxTokens: req.MaxTokens, System: req.System, Stream: true}
	if body.MaxTokens == 0 {
		body.MaxTokens = 8192
	}
	for _, m := range req.Messages {
		msgs, blocks, err := convertAnthropic(m)
		if err != nil {
			FinishStream(events, "", nil, Usage{}, err)
			return
		}
		for _, s := range msgs {
			body.Messages = append(body.Messages, s)
		}
		for _, b := range blocks {
			if len(body.Messages) > 0 {
				body.Messages[len(body.Messages)-1].Content = append(body.Messages[len(body.Messages)-1].Content, b)
			} else {
				body.Messages = append(body.Messages, antMsg{Role: "user", Content: []antContentBlock{b}})
			}
		}
	}
	for _, t := range req.Tools {
		var tool struct {
			Name        string          `json:"name"`
			Description string          `json:"description"`
			Parameters  json.RawMessage `json:"input_schema"`
		}
		tool.Name = t.Name
		tool.Description = t.Description
		tool.Parameters = t.Parameters
		body.Tools = append(body.Tools, tool)
	}

	payload, _ := json.Marshal(body)
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, p.base()+"/v1/messages", bytes.NewReader(payload))
	if err != nil {
		FinishStream(events, "", nil, Usage{}, err)
		return
	}
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("anthropic-version", "2023-06-01")
	if p.APIKey != "" {
		httpReq.Header.Set("x-api-key", p.APIKey)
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
		FinishStream(events, "", nil, Usage{}, fmt.Errorf("anthropic: %s: %s", resp.Status, strings.TrimSpace(string(b))))
		return
	}

	var fullText strings.Builder
	usage := Usage{}
	toolBufs := map[string]*strings.Builder{}
	var toolOrder []string
	toolMeta := map[string]ToolCall{}

	sc := bufio.NewScanner(resp.Body)
	sc.Buffer(make([]byte, 0, 64*1024), 4*1024*1024)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if !strings.HasPrefix(line, "data:") {
			continue
		}
		data := strings.TrimSpace(strings.TrimPrefix(line, "data:"))
		if data == "" {
			continue
		}
		var ev antStreamEvent
		if err := json.Unmarshal([]byte(data), &ev); err != nil {
			continue
		}
		if ev.Error != nil {
			FinishStream(events, "", nil, usage, fmt.Errorf("anthropic: %s", ev.Error.Message))
			return
		}
		switch ev.Type {
		case "message_start":
			usage.InputTokens = ev.Message.Usage.InputTokens +
				ev.Message.Usage.CacheReadInputTokens +
				ev.Message.Usage.CacheCreationInputTokens
		case "content_block_start":
			cb := ev.ContentBlock
			if cb.Type == "tool_use" && cb.ID != "" {
				toolBufs[cb.ID] = &strings.Builder{}
				toolOrder = append(toolOrder, cb.ID)
				toolMeta[cb.ID] = ToolCall{ID: cb.ID, Name: cb.Name}
			}
		case "content_block_delta":
			if ev.Delta.Type == "text_delta" {
				fullText.WriteString(ev.Delta.Text)
				select {
				case events <- StreamEvent{Kind: EventTextDelta, Text: ev.Delta.Text}:
				case <-ctx.Done():
					FinishStream(events, fullText.String(), nil, usage, ctx.Err())
					return
				}
			}
			if ev.Delta.Type == "input_json_delta" {
				if id := toolOrderAt(toolOrder, ev.Index); id != "" && toolBufs[id] != nil {
					toolBufs[id].WriteString(ev.Delta.PartialJSON)
				}
			}
		case "message_delta":
			usage.OutputTokens = ev.Usage.OutputTokens
		case "error":
			if ev.Error != nil {
				FinishStream(events, "", nil, usage, fmt.Errorf("anthropic: %s", ev.Error.Message))
				return
			}
		}
	}
	if err := sc.Err(); err != nil && ctx.Err() == nil {
		FinishStream(events, "", nil, usage, err)
		return
	}

	var calls []ToolCall
	for _, id := range toolOrder {
		c := toolMeta[id]
		if s := toolBufs[id].String(); len(s) > 0 && json.Valid([]byte(s)) {
			c.Args = json.RawMessage(s)
		} else {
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

func toolOrderAt(ids []string, i int) string {
	if i >= 0 && i < len(ids) {
		return ids[i]
	}
	return ""
}

type antMsg struct {
	Role    string            `json:"role"`
	Content []antContentBlock `json:"content"`
}

// convertAnthropic converts our Message into Anthropic wire messages.
// It returns complete messages plus extra content blocks that must be
// appended to the last emitted message.
func convertAnthropic(m Message) ([]antMsg, []antContentBlock, error) {
	switch m.Role {
	case RoleAssistant:
		if len(m.ToolCalls) > 0 {
			var blocks []antContentBlock
			if m.Text != "" {
				blocks = append(blocks, antContentBlock{Type: "text", Text: m.Text})
			}
			for _, tc := range m.ToolCalls {
				args := tc.Args
				if len(args) == 0 {
					args = json.RawMessage("{}")
				}
				blocks = append(blocks, antContentBlock{Type: "tool_use", ID: tc.ID, Name: tc.Name, Input: args})
			}
			return []antMsg{{Role: "assistant", Content: blocks}}, nil, nil
		}
		return []antMsg{{Role: "assistant", Content: []antContentBlock{{Type: "text", Text: m.Text}}}}, nil, nil
	case RoleUser:
		if len(m.ToolResults) > 0 {
			var blocks []antContentBlock
			for _, tr := range m.ToolResults {
				blocks = append(blocks, antContentBlock{
					Type:      "tool_result",
					ToolUseID: tr.ToolCallID,
					Content:   tr.Output,
					IsError:   tr.IsError,
				})
			}
			if m.Text != "" {
				blocks = append(blocks, antContentBlock{Type: "text", Text: m.Text})
			}
			return []antMsg{{Role: "user", Content: blocks}}, nil, nil
		}
		return []antMsg{{Role: "user", Content: []antContentBlock{{Type: "text", Text: m.Text}}}}, nil, nil
	case RoleSystem:
		return nil, nil, nil // system is a top-level field
	default:
		return nil, nil, fmt.Errorf("unknown role %q", m.Role)
	}
}

