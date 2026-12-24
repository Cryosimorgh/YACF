// Package gui tests exercise the chat endpoint's NDJSON streaming.
package gui_test

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"rimeforge-go/internal/agent"
	"rimeforge-go/internal/app"
	"rimeforge-go/internal/gui"
	gitpkg "rimeforge-go/internal/git"
	"rimeforge-go/internal/relay"
	"rimeforge-go/internal/sessions"
)

// fakeBackend implements gui.Backend with a scripted event sequence.
type fakeBackend struct {
	Events []agent.Event
}

func (f *fakeBackend) Settings() app.Snapshot {
	return app.Snapshot{Provider: "openai", Model: "gpt-4o", Mode: "act"}
}

func (f *fakeBackend) Run(ctx context.Context, prompt string, onEvent func(agent.Event)) error {
	for _, ev := range f.Events {
		onEvent(ev)
	}
	return nil
}

func (f *fakeBackend) Stop()          {}
func (f *fakeBackend) Steer(string) bool { return false }
func (f *fakeBackend) ClearSession()  {}
func (f *fakeBackend) CompactSession(ctx context.Context) (int, error) {
	return 0, nil
}
func (f *fakeBackend) GitStatus() (*gitpkg.Status, error) {
	return &gitpkg.Status{Staged: []string{}, Modified: []string{}, Untracked: []string{}}, nil
}
func (f *fakeBackend) GitDiff(string, bool) (string, error) { return "", nil }
func (f *fakeBackend) GitAction(string, string, string) (string, error) {
	return "ok", nil
}

func (f *fakeBackend) Sessions() []sessions.Info { return nil }

func (f *fakeBackend) NewSession(mode sessions.Mode) (*sessions.Session, error) {
	return &sessions.Session{ID: "new", Mode: mode}, nil
}

func (f *fakeBackend) OpenSession(id string) error { return nil }

func (f *fakeBackend) DeleteSession(id string) error { return nil }

func (f *fakeBackend) CurrentSession() *sessions.Session {
	return &sessions.Session{ID: "cur"}
}

func (f *fakeBackend) SetMode(mode sessions.Mode) error { return nil }

func (f *fakeBackend) UpdateSettings(ctx context.Context, p app.SettingsPatch) error {
	return nil
}

func (f *fakeBackend) Models(ctx context.Context) []string {
	return []string{"gpt-4o"}
}

func (f *fakeBackend) Answer(question, answer string) bool { return true }

func (f *fakeBackend) RelayStatus() relay.Status { return relay.Disconnected }

// TestChatStream verifies the NDJSON event sequence and content.
func TestChatStream(t *testing.T) {
	b := &fakeBackend{Events: []agent.Event{
		agent.Event{Kind: agent.TextDelta, Text: "listing"},
		agent.Event{Kind: agent.ToolStart, Tool: &agent.ToolInfo{Name: "list_dir", Args: `{"path":"."}`}},
		agent.Event{Kind: agent.ToolDone, Tool: &agent.ToolInfo{
			Name: "list_dir", Args: `{"path":"."}`, Output: "go.mod\nmain.go",
		}},
		agent.Event{Kind: agent.TextDelta, Text: " done."},
		agent.Event{Kind: agent.Done},
	}}
	ts := gui.NewTestServer(b)
	defer ts.Close()

	res, err := http.Post(ts.URL+"/api/chat", "application/json", strings.NewReader(`{"prompt":"hi"}`))
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		t.Fatalf("status %d", res.StatusCode)
	}

	dec := json.NewDecoder(res.Body)
	var buf strings.Builder
	for {
		var ev struct {
			Type string `json:"type"`
			Text string `json:"text"`
			Tool struct {
				Name string `json:"name"`
			} `json:"tool"`
		}
		if err := dec.Decode(&ev); err != nil {
			break
		}
		switch ev.Type {
		case "delta":
			buf.WriteString("delta:" + ev.Text + " ")
		case "tool_start", "tool_done":
			buf.WriteString(ev.Type + ":" + ev.Tool.Name + " ")
		case "done":
			buf.WriteString("done ")
		case "error":
			t.Fatalf("unexpected error event: %s", ev.Text)
		}
	}
	out := buf.String()
	for _, want := range []string{"delta:listing", "tool_start:list_dir", "tool_done:list_dir", "delta: done.", "done"} {
		if !strings.Contains(out, want) {
			t.Errorf("missing %q in stream:\n%s", want, out)
		}
	}
}

func TestChatEmptyPrompt(t *testing.T) {
	ts := gui.NewTestServer(&fakeBackend{})
	defer ts.Close()
	res, err := http.Post(ts.URL+"/api/chat", "application/json", strings.NewReader(`{"prompt":"   "}`))
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != 400 {
		t.Errorf("want 400, got %d", res.StatusCode)
	}
}


