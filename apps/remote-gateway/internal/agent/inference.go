package agent

import (
	"bufio"
	"bytes"
	"compress/gzip"
	"context"
	"crypto/tls"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"rimeforge-remote/internal/relaytransport"
)

type Profile struct {
	Name      string `json:"name"`
	BaseURL   string `json:"baseUrl"`
	Key       string `json:"key,omitempty"`
	Model     string `json:"model"`
	Relay     bool   `json:"relay"`
	Context   int    `json:"context"`
	MaxTokens int    `json:"maxTokens"`
}
type pairing struct{ Relay, Account, Token, RelayFingerprint, HostFingerprint, EndToEndKey string }

// Usage carries token counts from a single API call.
type Usage struct {
	PromptTokens     int `json:"prompt_tokens"`
	CompletionTokens int `json:"completion_tokens"`
	TotalTokens      int `json:"total_tokens"`
	CacheReadTokens  int `json:"cache_read_input_tokens"`
	CacheWriteTokens int `json:"cache_creation_input_tokens"`
}

var hex64 = regexp.MustCompile("(?i)^[a-f0-9]{64}$")
var hex16 = regexp.MustCompile("(?i)^[a-f0-9]{16}$")

type Message struct {
	Role       string     `json:"role"`
	Content    string     `json:"content"`
	ToolCalls  []ToolCall `json:"tool_calls,omitempty"`
	ToolCallID string     `json:"tool_call_id,omitempty"`
}
type ToolCall struct {
	ID       string   `json:"id"`
	Type     string   `json:"type"`
	Function Function `json:"function"`
}
type Function struct {
	Name      string `json:"name"`
	Arguments string `json:"arguments"`
}
type Tool struct {
	Type     string         `json:"type"`
	Function map[string]any `json:"function"`
}
type Client struct {
	HTTP      *http.Client
	Base, Key string
	Compress  bool
	Model     string
	MaxTokens int
}

func origin(input string) (*url.URL, error) {
	if !strings.Contains(input, "://") {
		input = "https://" + input
	}
	u, err := url.Parse(input)
	if err != nil || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || u.RawPath != "" {
		return nil, errors.New("invalid API address")
	}
	return u, nil
}
func NewClient(p Profile) (*Client, error) {
	u, err := origin(strings.TrimSpace(p.BaseURL))
	if err != nil {
		return nil, err
	}
	tr := &http.Transport{Proxy: nil, DialContext: (&net.Dialer{Timeout: 10 * time.Second}).DialContext, TLSHandshakeTimeout: 10 * time.Second, ResponseHeaderTimeout: 5 * time.Minute, IdleConnTimeout: 30 * time.Second}
	c := &Client{HTTP: &http.Client{Transport: tr, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}, Key: strings.TrimSpace(p.Key), Model: p.Model, MaxTokens: p.MaxTokens}
	if c.MaxTokens <= 0 {
		c.MaxTokens = 4096
	}
	if !p.Relay {
		if u.Scheme != "http" && u.Scheme != "https" {
			return nil, errors.New("direct API requires HTTP(S)")
		}
		if strings.HasPrefix(c.Key, "rf-") {
			return nil, errors.New("relay credentials require relay mode")
		}
		c.Base = strings.TrimRight(u.String(), "/")
		if u.Path == "" || u.Path == "/" {
			c.Base += "/v1"
		}
		return c, nil
	}
	if u.Scheme != "https" || (u.Path != "" && u.Path != "/") {
		return nil, errors.New("relay must be an HTTPS origin")
	}
	u.Path = ""
	c.Compress = true
	if strings.HasPrefix(c.Key, "rf-forward1.") {
		parts := strings.Split(strings.TrimPrefix(c.Key, "rf-forward1."), ".")
		if len(parts) != 3 || !hex64.MatchString(parts[0]) || !hex16.MatchString(parts[1]) || !hex64.MatchString(parts[2]) {
			return nil, errors.New("invalid forwarding key")
		}
		tr.TLSClientConfig = relaytransport.PinnedTLS(parts[0])
		tr.ForceAttemptHTTP2 = false
		c.Base = u.String() + "/v1"
		return c, nil
	}
	raw := []byte(strings.TrimPrefix(c.Key, "rf-tunnel:"))
	if strings.HasPrefix(c.Key, "rf-access1.") {
		encoded := strings.TrimPrefix(c.Key, "rf-access1.")
		if len(encoded) > 4096 {
			return nil, errors.New("invalid access key")
		}
		raw, err = base64.RawURLEncoding.DecodeString(encoded)
		if err != nil {
			return nil, errors.New("invalid access key")
		}
	}
	var key pairing
	if json.Unmarshal(raw, &key) != nil || !hex16.MatchString(key.Account) || !hex64.MatchString(key.Token) || !hex64.MatchString(key.RelayFingerprint) || !hex64.MatchString(key.HostFingerprint) || !hex64.MatchString(key.EndToEndKey) {
		return nil, errors.New("use the client access key from the model host")
	}
	if key.Relay != "" {
		r, e := origin(key.Relay)
		if e != nil || r.Scheme != "https" || !strings.EqualFold(r.Host, u.Host) || (r.Path != "" && r.Path != "/") {
			return nil, errors.New("pairing key belongs to another relay")
		}
	}
	tr.DisableKeepAlives = true
	tr.ForceAttemptHTTP2 = false
	tr.DialTLSContext = func(ctx context.Context, _, _ string) (net.Conn, error) {
		connection, e := relaytransport.DialContext(ctx, u.String(), key.RelayFingerprint, key.Account, key.Token, "client")
		if e != nil {
			return nil, e
		}
		inner := tls.Client(connection, relaytransport.PinnedTLS(key.HostFingerprint))
		h, cancel := context.WithTimeout(ctx, 10*time.Second)
		defer cancel()
		if e = inner.HandshakeContext(h); e != nil {
			connection.Close()
			return nil, e
		}
		return inner, nil
	}
	c.Base = "https://private-model/v1"
	c.Key = key.EndToEndKey
	return c, nil
}
func (c *Client) request(ctx context.Context, method, route string, data any) (*http.Response, error) {
	var body io.Reader
	if data != nil {
		b, e := json.Marshal(data)
		if e != nil {
			return nil, e
		}
		if len(b) > 64<<20 {
			return nil, errors.New("request too large")
		}
		if c.Compress {
			var packed bytes.Buffer
			gz := gzip.NewWriter(&packed)
			if _, e = gz.Write(b); e != nil {
				return nil, e
			}
			if e = gz.Close(); e != nil {
				return nil, e
			}
			body = &packed
		} else {
			body = bytes.NewReader(b)
		}
	}
	req, e := http.NewRequestWithContext(ctx, method, c.Base+route, body)
	if e != nil {
		return nil, e
	}
	if c.Key != "" {
		req.Header.Set("Authorization", "Bearer "+c.Key)
	}
	req.Header.Set("Accept", "application/json, text/event-stream")
	if data != nil {
		req.Header.Set("Content-Type", "application/json")
		if c.Compress {
			req.Header.Set("Content-Encoding", "gzip")
		}
	}
	res, e := c.HTTP.Do(req)
	if e != nil {
		return nil, e
	}
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		res.Body.Close()
		return nil, fmt.Errorf("model request failed (HTTP %d)", res.StatusCode)
	}
	return res, nil
}
func (c *Client) Models(ctx context.Context) ([]string, error) {
	res, e := c.request(ctx, "GET", "/models", nil)
	if e != nil {
		return nil, e
	}
	defer res.Body.Close()
	var result struct {
		Data []struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	if e = json.NewDecoder(io.LimitReader(res.Body, 4<<20)).Decode(&result); e != nil {
		return nil, e
	}
	var models []string
	for _, m := range result.Data {
		if m.ID != "" {
			models = append(models, m.ID)
		}
	}
	return models, nil
}

type streamChunk struct {
	Error   json.RawMessage `json:"error"`
	Usage   *Usage          `json:"usage"`
	Choices []struct {
		Delta struct {
			Content        string `json:"content"`
			Reasoning      string `json:"reasoning_content"`
			OtherReasoning string `json:"reasoning"`
			ToolCalls      []struct {
				Index    int      `json:"index"`
				ID       string   `json:"id"`
				Function Function `json:"function"`
			} `json:"tool_calls"`
		} `json:"delta"`
		Finish string `json:"finish_reason"`
	} `json:"choices"`
}

func (c *Client) Complete(ctx context.Context, messages []Message, tools []Tool, onText, onReason func(string) error, onUsage func(Usage) error) (Message, error) {
	payload := map[string]any{"model": c.Model, "messages": messages, "stream": true, "max_tokens": c.MaxTokens}
	if len(tools) > 0 {
		payload["tools"] = tools
		payload["tool_choice"] = "auto"
	}
	res, e := c.request(ctx, "POST", "/chat/completions", payload)
	if e != nil {
		return Message{}, e
	}
	defer res.Body.Close()
	return decodeStream(res.Body, onText, onReason, onUsage)
}
func decodeStream(r io.Reader, onText, onReason func(string) error, onUsage func(Usage) error) (Message, error) {
	var text strings.Builder
	calls := map[int]*ToolCall{}
	done := false
	finished := false
	finish := ""
	var lastUsage *Usage
	scan := bufio.NewScanner(r)
	scan.Buffer(make([]byte, 4096), 2<<20)
	var event strings.Builder
	consume := func() error {
		s := strings.TrimSpace(event.String())
		event.Reset()
		if s == "" {
			return nil
		}
		if s == "[DONE]" {
			done = true
			return nil
		}
		var chunk streamChunk
		if e := json.Unmarshal([]byte(s), &chunk); e != nil {
			return fmt.Errorf("invalid model stream event: %w", e)
		}
		if len(chunk.Error) > 0 && string(chunk.Error) != "null" {
			return errors.New("model returned a streaming error")
		}
		// Capture usage if present (some providers send it in final chunk).
		if chunk.Usage != nil {
			lastUsage = chunk.Usage
		}
		if len(chunk.Choices) == 0 {
			return nil
		}
		choice := chunk.Choices[0]
		d := choice.Delta
		reason := d.Reasoning
		if reason == "" {
			reason = d.OtherReasoning
		}
		if reason != "" && onReason != nil {
			if e := onReason(reason); e != nil {
				return e
			}
		}
		if d.Content != "" {
			if text.Len()+len(d.Content) > 1<<20 {
				return errors.New("assistant output exceeds 1 MiB")
			}
			text.WriteString(d.Content)
			if onText != nil {
				if e := onText(d.Content); e != nil {
					return e
				}
			}
		}
		for _, fragment := range d.ToolCalls {
			if fragment.Index < 0 || fragment.Index >= 32 {
				return errors.New("invalid tool index")
			}
			call := calls[fragment.Index]
			if call == nil {
				call = &ToolCall{Type: "function"}
				calls[fragment.Index] = call
			}
			call.ID += fragment.ID
			call.Function.Name += fragment.Function.Name
			call.Function.Arguments += fragment.Function.Arguments
			if len(call.ID) > 256 || len(call.Function.Name) > 128 || len(call.Function.Arguments) > 256<<10 {
				return errors.New("tool call too large")
			}
		}
		if choice.Finish != "" {
			finished = true
			finish = choice.Finish
		}
		return nil
	}
	for scan.Scan() {
		line := scan.Text()
		if line == "" {
			if e := consume(); e != nil {
				return Message{}, e
			}
			if done {
				break
			}
			continue
		}
		if strings.HasPrefix(line, "data:") {
			if event.Len() > 0 {
				event.WriteByte('\n')
			}
			event.WriteString(strings.TrimPrefix(strings.TrimPrefix(line, "data:"), " "))
			if event.Len() > 2<<20 {
				return Message{}, errors.New("stream event too large")
			}
		}
	}
	if e := scan.Err(); e != nil {
		return Message{}, e
	}
	if event.Len() > 0 {
		if e := consume(); e != nil {
			return Message{}, e
		}
	}
	if !done && !finished {
		return Message{}, errors.New("stream interrupted before completion")
	}
	if finish == "length" || finish == "content_filter" || finish == "error" {
		return Message{}, fmt.Errorf("incomplete model response (%s)", finish)
	}
	m := Message{Role: "assistant", Content: text.String()}
	for i := 0; i < 32; i++ {
		if t := calls[i]; t != nil {
			if t.ID == "" || t.Function.Name == "" || !json.Valid([]byte(t.Function.Arguments)) {
				return Message{}, errors.New("incomplete tool call")
			}
			m.ToolCalls = append(m.ToolCalls, *t)
		}
	}
	if len(m.ToolCalls) == 0 && strings.TrimSpace(m.Content) == "" {
		return Message{}, errors.New("model completed without answer or tool call")
	}
	if finish == "tool_calls" && len(m.ToolCalls) == 0 {
		return Message{}, errors.New("model omitted tool calls")
	}
	// Report usage after successful parse so callbacks see a valid response.
	if lastUsage != nil && onUsage != nil {
		if e := onUsage(*lastUsage); e != nil {
			return Message{}, e
		}
	}
	return m, nil
}
