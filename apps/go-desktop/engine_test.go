package main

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

func TestAgentApproval(t *testing.T) {
	for _, allow := range []bool{true, false} {
		t.Run(fmt.Sprint(allow), func(t *testing.T) {
			root := t.TempDir()
			w, e := openWorkspace(root)
			if e != nil {
				t.Fatal(e)
			}
			requests := 0
			server := httptest.NewServer(http.HandlerFunc(func(rw http.ResponseWriter, r *http.Request) {
				requests++
				var body struct {
					Messages []Message
					Tools    []Tool
				}
				if e := json.NewDecoder(r.Body).Decode(&body); e != nil {
					t.Error(e)
					return
				}
				rw.Header().Set("Content-Type", "text/event-stream")
				if requests == 1 {
					if len(body.Tools) == 0 {
						t.Error("tools not sent")
					}
					frames := []string{`{"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call-1","function":{"name":"write_file","arguments":"{\"path\":\"hello.txt\", "}}]}}]}`, `{"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"\"content\":\"hello\"}"}}]},"finish_reason":"tool_calls"}]}`}
					for _, f := range frames {
						fmt.Fprintf(rw, "data: %s\r\n\r\n", f)
					}
				} else {
					last := body.Messages[len(body.Messages)-1]
					if last.ToolCallID != "call-1" || allow != strings.HasPrefix(last.Content, "Wrote") {
						t.Errorf("unexpected tool result: %+v", last)
					}
					fmt.Fprint(rw, "data: {\"choices\":[{\"delta\":{\"content\":\"Done ✓\"},\"finish_reason\":\"stop\"}]}\r\n\r\n")
				}
				fmt.Fprint(rw, "data: [DONE]\r\n\r\n")
			}))
			defer server.Close()
			ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()
			var last []Message
			approvals := 0
			err := run(ctx, Config{server.URL, "mock", ""}, nil, "create file", Options{Workspace: w, Act: true}, func(e Event) {
				if e.History != nil {
					last = e.History
				}
				if e.Approval != nil {
					approvals++
					e.Approval.Reply <- allow
				}
			})
			if err != nil {
				t.Fatal(err)
			}
			if requests != 2 || approvals != 1 || last[len(last)-1].Content != "Done ✓" {
				t.Fatalf("requests=%d approvals=%d history=%v", requests, approvals, last)
			}
			b, e := os.ReadFile(filepath.Join(root, "hello.txt"))
			if allow {
				if e != nil || string(b) != "hello" {
					t.Fatalf("write: %s %v", b, e)
				}
			} else if !os.IsNotExist(e) {
				t.Fatal("denied write created file")
			}
		})
	}
}
func TestWorkspace(t *testing.T) {
	w, _ := openWorkspace(t.TempDir())
	for _, p := range []string{"../secret", ".git/config", "a/../b", "NUL.txt", "C:\\test"} {
		if _, _, e := w.preview(p, "x"); e == nil {
			t.Errorf("accepted %s", p)
		}
	}
	if _, e := w.write("main.go", "func restore_session() {}", "", false); e != nil {
		t.Fatal(e)
	}
	if _, e := w.write("main.go", "new", "stale", true); e == nil {
		t.Fatal("stale write allowed")
	}
	g, e := w.index()
	if e != nil {
		t.Fatal(e)
	}
	if !strings.Contains(g.locate("restore_session"), "main.go:1") {
		t.Fatal("symbol absent")
	}
	if _, e := w.readSource("main.go", 1, 1); e != nil {
		t.Fatal(e)
	}
}
func TestMemoryAndSessions(t *testing.T) {
	s := Store{t.TempDir()}
	if e := s.remember("instruction", "Use Go"); e != nil {
		t.Fatal(e)
	}
	if e := s.remember("instruction", "Use Go"); e != nil {
		t.Fatal(e)
	}
	m, e := s.memory()
	if e != nil || len(m) != 1 {
		t.Fatal(m, e)
	}
	v := Session{ID: id(), Title: "test", History: []Message{{Role: "user", Content: "hi"}}}
	if e := s.save(&v); e != nil {
		t.Fatal(e)
	}
	v2, e := s.load(v.ID)
	if e != nil || v2.History[0].Content != "hi" {
		t.Fatal(v2, e)
	}
	if e := s.forget(0); e != nil {
		t.Fatal(e)
	}
	m, _ = s.memory()
	if len(m) != 0 {
		t.Fatal("memory not removed")
	}
}
func TestCancelAndEndpoint(t *testing.T) {
	if (Config{"http://example.com", "m", ""}).validate() == nil {
		t.Fatal("nonlocal HTTP accepted")
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if e := run(ctx, Config{"http://127.0.0.1:1", "m", ""}, nil, "cancel", Options{}, func(Event) {}); e == nil {
		t.Fatal("cancel ignored")
	}
}
func TestCompactionRetainsToolGroup(t *testing.T) {
	h := []Message{{Role: "user", Content: "older"}, {Role: "assistant", Content: "old answer"}, {Role: "user", Content: "new"}, {Role: "assistant", ToolCalls: []ToolCall{{ID: "a"}}}, {Role: "tool", ToolCallID: "a", Content: "result"}}
	c := compactor{prefix: 2, summary: "old summary"}
	m := c.projected(h)
	if len(m) != 4 || m[1].Content != "new" || m[3].ToolCallID != "a" || len(h) != 5 {
		t.Fatal(m)
	}
}
