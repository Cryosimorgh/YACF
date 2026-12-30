package agent

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func event(w http.ResponseWriter, v any) {
	b, _ := json.Marshal(v)
	fmt.Fprintf(w, "data: %s\n\n", b)
	if f, ok := w.(http.Flusher); ok {
		f.Flush()
	}
}
func delta(w http.ResponseWriter, d map[string]any, finish string) {
	event(w, map[string]any{"choices": []any{map[string]any{"delta": d, "finish_reason": finish}}})
}
func TestAgentToolLoopAndDurableReasoning(t *testing.T) {
	root := t.TempDir()
	if e := os.WriteFile(filepath.Join(root, "hello.txt"), []byte("hello world"), 0600); e != nil {
		t.Fatal(e)
	}
	store, e := OpenStore(t.TempDir())
	if e != nil {
		t.Fatal(e)
	}
	defer store.Close()
	ws, e := NewWorkspace(root)
	if e != nil {
		t.Fatal(e)
	}
	ws.Plan = true
	session, e := store.NewSession(root, "New task")
	if e != nil {
		t.Fatal(e)
	}
	n := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/models" {
			fmt.Fprint(w, `{"data":[{"id":"mock"}]}`)
			return
		}
		if r.Header.Get("Authorization") != "Bearer test-key" {
			t.Error("API key omitted")
		}
		var payload struct {
			Messages []Message
			Tools    []Tool
		}
		if e := json.NewDecoder(r.Body).Decode(&payload); e != nil {
			t.Error(e)
		}
		if len(payload.Tools) != 3 {
			t.Errorf("plan tools %d", len(payload.Tools))
		}
		w.Header().Set("Content-Type", "text/event-stream")
		n++
		if n == 1 {
			for j := 0; j < 20; j++ {
				delta(w, map[string]any{"reasoning_content": strings.Repeat("reasoning ", 500)}, "")
			}
			delta(w, map[string]any{"tool_calls": []any{map[string]any{"index": 0, "id": "read1", "function": map[string]string{"name": "read_file", "arguments": "{\"path\":"}}}}, "")
			delta(w, map[string]any{"tool_calls": []any{map[string]any{"index": 0, "function": map[string]string{"arguments": "\"hello.txt\"}"}}}}, "tool_calls")
		} else {
			last := payload.Messages[len(payload.Messages)-1]
			if last.Role != "tool" || last.ToolCallID != "read1" || !strings.Contains(last.Content, "hello world") {
				t.Errorf("bad tool result: %+v", last)
			}
			delta(w, map[string]any{"content": "Verified hello world"}, "stop")
		}
		fmt.Fprint(w, "data: [DONE]\n\n")
	}))
	defer server.Close()
	client, e := NewClient(Profile{BaseURL: server.URL, Key: "test-key", Model: "mock", MaxTokens: 512})
	if e != nil {
		t.Fatal(e)
	}
	ms, e := client.Models(context.Background())
	if e != nil || len(ms) != 1 || ms[0] != "mock" {
		t.Fatal(ms, e)
	}
	var text strings.Builder
	r := Runner{Store: store, Workspace: ws, Client: client, ContextWindow: 8192, Text: func(s string) error { text.WriteString(s); return nil }}
	if e = r.Run(context.Background(), session, "Inspect hello.txt"); e != nil {
		t.Fatal(e)
	}
	if n != 2 || text.String() != "Verified hello world" {
		t.Fatal(n, text.String())
	}
	rows, e := store.Messages(session, 0)
	if e != nil || len(rows) != 4 {
		t.Fatal(len(rows), e)
	}
	pages, e := store.ReasonPages(session)
	if e != nil || len(pages) < 2 {
		t.Fatal(pages, e)
	}
	for _, p := range pages {
		if p.CompressedBytes >= 1000 {
			t.Fatal("reasoning not compressed", p)
		}
		s, e := store.Reason(session, p.ID)
		if e != nil || !strings.Contains(s, "reasoning") {
			t.Fatal(e)
		}
	}
	if _, e = store.Reason(session+1, pages[0].ID); e == nil {
		t.Fatal("cross-session read")
	}
}
func TestWorkspaceSafetyAndApproval(t *testing.T) {
	root := t.TempDir()
	external := t.TempDir()
	os.WriteFile(filepath.Join(external, "secret"), []byte("secret"), 0600)
	w, e := NewWorkspace(root)
	if e != nil {
		t.Fatal(e)
	}
	call := func(name, args string) string {
		return w.Execute(context.Background(), ToolCall{Function: Function{Name: name, Arguments: args}})
	}
	if got := call("read_file", `{"path":"../secret"}`); !strings.HasPrefix(got, "ERROR") {
		t.Fatal(got)
	}
	if e = os.Symlink(external, filepath.Join(root, "link")); e == nil {
		if got := call("read_file", `{"path":"link/secret"}`); !strings.HasPrefix(got, "ERROR") {
			t.Fatal(got)
		}
	}
	if got := call("write_file", `{"path":"a.txt","content":"first"}`); !strings.Contains(got, "declined") {
		t.Fatal(got)
	}
	w.Approve = func(context.Context, string) bool { return true }
	if got := call("write_file", `{"path":"a.txt","content":"first"}`); !strings.Contains(got, "Wrote") {
		t.Fatal(got)
	}
	if got := call("edit_file", `{"path":"a.txt","old":"first","new":"second"}`); !strings.Contains(got, "Wrote") {
		t.Fatal(got)
	}
	raw, _ := os.ReadFile(filepath.Join(root, "a.txt"))
	if string(raw) != "second" {
		t.Fatal(string(raw))
	}
	w.Plan = true
	if got := call("write_file", `{"path":"b.txt","content":"no"}`); !strings.Contains(got, "plan mode") {
		t.Fatal(got)
	}
}
func TestInterruptedStreamAndToolRecovery(t *testing.T) {
	if _, e := decodeStream(strings.NewReader("data: {\"choices\":[{\"delta\":{\"content\":\"partial\"}}]}\n\n"), nil, nil, nil); e == nil {
		t.Fatal("partial accepted")
	}
	store, e := OpenStore(t.TempDir())
	if e != nil {
		t.Fatal(e)
	}
	defer store.Close()
	id, _ := store.NewSession("test", "New task")
	store.Append(id, Message{Role: "user", Content: "edit"})
	store.Append(id, Message{Role: "assistant", ToolCalls: []ToolCall{{ID: "a", Type: "function", Function: Function{Name: "write_file", Arguments: "{}"}}}})
	r := Runner{Store: store}
	if e = r.RepairInterruptedTools(id); e != nil {
		t.Fatal(e)
	}
	rows, _ := store.Messages(id, 0)
	if len(rows) != 3 || !strings.Contains(rows[2].Content, "unknown") {
		t.Fatal(rows)
	}
	if e = r.RepairInterruptedTools(id); e != nil {
		t.Fatal(e)
	}
	rows, _ = store.Messages(id, 0)
	if len(rows) != 3 {
		t.Fatal("duplicated tool result")
	}
}
func TestCancellation(t *testing.T) {
	started := make(chan struct{})
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		delta(w, map[string]any{"reasoning": "waiting"}, "")
		close(started)
		<-r.Context().Done()
	}))
	defer server.Close()
	c, _ := NewClient(Profile{BaseURL: server.URL, Model: "mock"})
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() { _, e := c.Complete(ctx, []Message{{Role: "user", Content: "wait"}}, nil, nil, nil, nil); done <- e }()
	select {
	case <-started:
	case <-time.After(5 * time.Second):
		t.Fatal("no stream")
	}
	cancel()
	select {
	case e := <-done:
		if e == nil {
			t.Fatal("cancel succeeded unexpectedly")
		}
	case <-time.After(5 * time.Second):
		t.Fatal("cancel hung")
	}
}

func TestCompactionAndShovePreserveOriginal(t *testing.T) {
	root := t.TempDir()
	store, e := OpenStore(t.TempDir())
	if e != nil {
		t.Fatal(e)
	}
	defer store.Close()
	ws, _ := NewWorkspace(root)
	ws.Plan = true
	id, _ := store.NewSession(root, "New task")
	for i := 0; i < 5; i++ {
		store.Append(id, Message{Role: "user", Content: fmt.Sprintf("requirement %d: %s", i, strings.Repeat("keep existing behavior ", 55))})
		store.Append(id, Message{Role: "assistant", Content: "Confirmed and tested: " + strings.Repeat("implementation details ", 32)})
	}
	store.Append(id, Message{Role: "user", Content: "Latest request: preserve exact identifier XYZ."})
	calls := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var payload struct{ Messages []Message }
		json.NewDecoder(r.Body).Decode(&payload)
		calls++
		if !strings.Contains(payload.Messages[0].Content, "handoff summary") {
			t.Errorf("expected compaction call")
		}
		delta(w, map[string]any{"content": "Historical requirements 0–4: keep existing behavior; confirmed implementation details."}, "stop")
		fmt.Fprint(w, "data: [DONE]\n\n")
	}))
	defer server.Close()
	client, _ := NewClient(Profile{BaseURL: server.URL, Model: "mock", MaxTokens: 500})
	shoves := make(chan string, 1)
	shoves <- "Additional requirement: never rename XYZ."
	r := Runner{Store: store, Workspace: ws, Client: client, ContextWindow: 4500, Shoves: shoves}
	if added, e := r.appendShoves(id); !added || e != nil {
		t.Fatal(added, e)
	}
	messages, e := r.fit(context.Background(), id)
	if e != nil {
		t.Fatal(e)
	}
	if calls == 0 {
		t.Fatal("summary not requested")
	}
	if !strings.Contains(messages[len(messages)-1].Content, "never rename XYZ") {
		t.Fatal("shove dropped")
	}
	all, _ := store.Messages(id, 0)
	if len(all) != 12 {
		t.Fatal("history deleted", len(all))
	}
	_, summary, e := store.Summary(id)
	if e != nil || summary == "" {
		t.Fatal("summary not persisted", e)
	}
}
