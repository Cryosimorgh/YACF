package main

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"rimeforge-remote/internal/agent"
)

// The release workflow passes the freshly built executable (not go run).
func TestPackagedExecutable(t *testing.T) {
	binary := os.Getenv("RIMEFORGE_SMOKE_BINARY")
	if binary == "" {
		t.Skip("set RIMEFORGE_SMOKE_BINARY to test the standalone executable")
	}
	dir := t.TempDir()
	data := filepath.Join(dir, "data")
	project := filepath.Join(dir, "project")
	if e := os.Mkdir(project, 0700); e != nil {
		t.Fatal(e)
	}
	ws, e := agent.NewWorkspace(project)
	if e != nil {
		t.Fatal(e)
	}
	model := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/chat/completions" {
			t.Errorf("unexpected route %s", r.URL.Path)
		}
		if r.Header.Get("Authorization") != "Bearer session-test" {
			t.Error("missing key")
		}
		w.Header().Set("Content-Type", "text/event-stream")
		fmt.Fprint(w, "data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"test reasoning\"}}]}\n\ndata: {\"choices\":[{\"delta\":{\"content\":\"native executable OK\"},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n")
	}))
	defer model.Close()
	cmd := exec.Command(binary, "--workspace", project, "--data", data, "--base-url", model.URL, "--model", "fake", "--prompt", "Test the standalone", "--plan")
	cmd.Env = append(os.Environ(), "RIMEFORGE_API_KEY=session-test")
	output, e := cmd.CombinedOutput()
	if e != nil || !strings.Contains(string(output), "native executable OK") {
		t.Fatalf("%v\n%s", e, output)
	}
	store, e := agent.OpenStore(data)
	if e != nil {
		t.Fatal(e)
	}
	defer store.Close()
	sessions, e := store.Sessions(ws.Root)
	if e != nil || len(sessions) != 1 {
		t.Fatal(sessions, e)
	}
	rows, e := store.Messages(sessions[0].ID, 0)
	if e != nil || len(rows) != 2 || rows[1].Content != "native executable OK" {
		t.Fatal(rows, e)
	}
	pages, e := store.ReasonPages(sessions[0].ID)
	if e != nil || len(pages) != 1 {
		t.Fatal(pages, e)
	}
	text, e := store.Reason(sessions[0].ID, pages[0].ID)
	if e != nil || text != "test reasoning" {
		t.Fatal(text, e)
	}
}
