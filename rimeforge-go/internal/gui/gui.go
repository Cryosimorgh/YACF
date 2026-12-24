// Package gui implements a local web UI for RimeForge: a small HTTP server
// that serves an embedded chat page and streams agent progress events as
// NDJSON. No external dependencies beyond the standard library.
package gui

import (
	"context"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"strconv"
	"strings"
	"time"

	"rimeforge-go/internal/agent"
	"rimeforge-go/internal/app"
	gitpkg "rimeforge-go/internal/git"
	"rimeforge-go/internal/relay"
	"rimeforge-go/internal/sessions"
)

//go:embed web
var webFS embed.FS

// Backend is everything the GUI endpoints need from the application core.
// *app.Hub satisfies it; tests use a lightweight fake.
type Backend interface {
	Settings() app.Snapshot
	Run(ctx context.Context, prompt string, onEvent func(agent.Event)) error
	Stop()
	Steer(msg string) bool

	Sessions() []sessions.Info
	NewSession(mode sessions.Mode) (*sessions.Session, error)
	OpenSession(id string) error
	DeleteSession(id string) error
	CurrentSession() *sessions.Session
	SetMode(mode sessions.Mode) error

	ClearSession()
	CompactSession(ctx context.Context) (int, error)

	GitStatus() (*gitpkg.Status, error)
	GitDiff(path string, staged bool) (string, error)
	GitAction(action, path, message string) (string, error)

	UpdateSettings(ctx context.Context, p app.SettingsPatch) error
	Models(ctx context.Context) []string
	Answer(question, answer string) bool
	RelayStatus() relay.Status
}

// Serve starts the GUI on port (0 picks a free port) and returns the
// actually-bound URL. It blocks until ctx is done.
func Serve(ctx context.Context, port int, b Backend) (string, error) {
	mux := http.NewServeMux()

	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" {
			http.NotFound(w, r)
			return
		}
		data, err := webFS.ReadFile("web/index.html")
		if err != nil {
			http.Error(w, err.Error(), 500)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Write(data)
	})

	writeJSON := func(w http.ResponseWriter, v any) {
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(v)
	}

	mux.HandleFunc("GET /api/info", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, b.Settings())
	})

	mux.HandleFunc("GET /api/sessions", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, b.Sessions())
	})

	mux.HandleFunc("POST /api/sessions/new", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Mode sessions.Mode `json:"mode"`
		}
		_ = json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&req)
		if req.Mode == "" {
			req.Mode = sessions.ModeAct
		}
		ses, err := b.NewSession(req.Mode)
		if err != nil {
			http.Error(w, err.Error(), 500)
			return
		}
		writeJSON(w, ses)
	})

	mux.HandleFunc("POST /api/sessions/open", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			ID string `json:"id"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&req); err != nil {
			http.Error(w, "bad request", 400)
			return
		}
		if err := b.OpenSession(req.ID); err != nil {
			http.Error(w, err.Error(), 404)
			return
		}
		writeJSON(w, map[string]bool{"ok": true})
	})

	mux.HandleFunc("POST /api/sessions/delete", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			ID string `json:"id"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&req); err != nil {
			http.Error(w, "bad request", 400)
			return
		}
		if err := b.DeleteSession(req.ID); err != nil {
			http.Error(w, err.Error(), 404)
			return
		}
		writeJSON(w, map[string]bool{"ok": true})
	})

	mux.HandleFunc("GET /api/session", func(w http.ResponseWriter, r *http.Request) {
		ses := b.CurrentSession()
		if ses == nil {
			writeJSON(w, map[string]bool{"empty": true})
			return
		}
		writeJSON(w, ses)
	})

	mux.HandleFunc("POST /api/mode", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Mode sessions.Mode `json:"mode"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&req); err != nil {
			http.Error(w, "bad request", 400)
			return
		}
		if err := b.SetMode(req.Mode); err != nil {
			http.Error(w, err.Error(), 400)
			return
		}
		writeJSON(w, map[string]bool{"ok": true})
	})

	mux.HandleFunc("POST /api/settings", func(w http.ResponseWriter, r *http.Request) {
		var patch app.SettingsPatch
		if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&patch); err != nil {
			http.Error(w, "bad request: "+err.Error(), 400)
			return
		}
		if err := b.UpdateSettings(r.Context(), patch); err != nil {
			http.Error(w, err.Error(), 500)
			return
		}
		writeJSON(w, map[string]bool{"ok": true})
	})

	mux.HandleFunc("GET /api/models", func(w http.ResponseWriter, r *http.Request) {
		models := b.Models(r.Context())
		if models == nil {
			models = []string{}
		}
		writeJSON(w, models)
	})

	mux.HandleFunc("POST /api/answer", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Question string `json:"question"`
			Answer   string `json:"answer"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&req); err != nil {
			http.Error(w, "bad request", 400)
			return
		}
		writeJSON(w, map[string]bool{"answered": b.Answer(req.Question, req.Answer)})
	})

	mux.HandleFunc("GET /api/status", func(w http.ResponseWriter, r *http.Request) {
		snap := b.Settings()
		writeJSON(w, map[string]any{
			"relay":     b.RelayStatus().String(),
			"messages":  snap.Messages,
			"tokensEst": snap.TokensEst,
		})
	})

	mux.HandleFunc("POST /api/stop", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "method not allowed", 405)
			return
		}
		b.Stop()
		writeJSON(w, map[string]bool{"ok": true})
	})

	mux.HandleFunc("POST /api/steer", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "method not allowed", 405)
			return
		}
		var req struct{ Message string `json:"message"` }
		if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&req); err != nil {
			http.Error(w, "bad request", 400)
			return
		}
		if strings.TrimSpace(req.Message) == "" {
			http.Error(w, "empty message", 400)
			return
		}
		ok := b.Steer(req.Message)
		writeJSON(w, map[string]bool{"queued": ok})
	})

	mux.HandleFunc("GET /api/git/status", func(w http.ResponseWriter, r *http.Request) {
		st, err := b.GitStatus()
		if err != nil {
			writeJSON(w, map[string]any{"error": err.Error()})
			return
		}
		writeJSON(w, st)
	})

	mux.HandleFunc("GET /api/git/diff", func(w http.ResponseWriter, r *http.Request) {
		d, err := b.GitDiff(r.URL.Query().Get("path"), r.URL.Query().Get("staged") == "1")
		if err != nil {
			http.Error(w, err.Error(), 400)
			return
		}
		writeJSON(w, map[string]string{"diff": d})
	})

	mux.HandleFunc("POST /api/git", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Action  string `json:"action"`
			Path    string `json:"path"`
			Message string `json:"message"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&req); err != nil {
			http.Error(w, "bad request", 400)
			return
		}
		out, err := b.GitAction(req.Action, req.Path, req.Message)
		if err != nil {
			http.Error(w, err.Error(), 400)
			return
		}
		writeJSON(w, map[string]any{"ok": true, "out": strings.TrimSpace(out)})
	})

	mux.HandleFunc("POST /api/chat", makeChatHandler(b))

	ln, err := net.Listen("tcp", "127.0.0.1:"+strconv.Itoa(port))
	if err != nil {
		return "", err
	}
	url := "http://" + ln.Addr().String()

	srv := &http.Server{Handler: mux}
	go func() {
		<-ctx.Done()
		ln.Close()
		srv.Close()
	}()
	go srv.Serve(ln)
	return url, nil
}

// NewTestServer starts an in-process HTTP server wrapping a fake Backend.
// Intended for tests. Callers use ts.URL and defer ts.Close().
func NewTestServer(b Backend) *TestServer {
	ctx, cancel := context.WithCancel(context.Background())
	url, err := Serve(ctx, 0, b)
	if err != nil {
		panic(err)
	}
	return &TestServer{URL: url, cancel: cancel}
}

// TestServer is the result of NewTestServer.
type TestServer struct {
	URL    string
	cancel context.CancelFunc
}

// Close stops the server.
func (ts *TestServer) Close() {
	ts.cancel()
}

// ndEvent is one NDJSON progress line.
type ndEvent struct {
	Type      string          `json:"type"`
	Text      string          `json:"text,omitempty"`
	Tool      *ndTool        `json:"tool,omitempty"`
	Clarify   json.RawMessage `json:"clarify,omitempty"`
	ClarifyID string          `json:"clarifyId,omitempty"`
}

type ndTool struct {
	Name         string   `json:"name"`
	Args         string   `json:"args,omitempty"`
	Output       string   `json:"output,omitempty"`
	IsError      bool     `json:"isError,omitempty"`
	Duration     int64    `json:"durationMs,omitempty"`
	FilesChanged []string `json:"filesChanged,omitempty"`
}

// chatAttachment is one file attached to a chat message (sent by the GUI).
type chatAttachment struct {
	Name  string `json:"name"`
	Size  int    `json:"size"`
	Content string `json:"content,omitempty"`
}

type chatRequest struct {
	Prompt      string           `json:"prompt"`
	Attachments []chatAttachment `json:"attachments"`
}

// withAttachments folds attached file contents into the prompt so the
// model sees them inline (plain text only; binary files get a stub).
func withAttachments(prompt string, atts []chatAttachment) string {
	if len(atts) == 0 {
		return prompt
	}
	var sb strings.Builder
	sb.WriteString(prompt)
	sb.WriteString("\n\nAttached files:")
	for _, a := range atts {
		sb.WriteString("\n── file: ")
		sb.WriteString(a.Name)
		if strings.TrimSpace(a.Content) == "" {
			sb.WriteString(fmt.Sprintf(" (<binary or unreadable, %d bytes>)", a.Size))
			continue
		}
		c := a.Content
		const cap = 200_000
		if len(c) > cap {
			c = c[:cap] + "\n… (truncated)"
		}
		sb.WriteString(" ──\n")
		sb.WriteString(c)
	}
	return sb.String()
}

func makeChatHandler(b Backend) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "method not allowed", 405)
			return
		}
		var req chatRequest
		if err := json.NewDecoder(io.LimitReader(r.Body, 4<<20)).Decode(&req); err != nil {
			http.Error(w, "bad request: "+err.Error(), 400)
			return
		}
		if strings.TrimSpace(req.Prompt) == "" {
			http.Error(w, "empty prompt", 400)
			return
		}

		// Slash commands: handled server-side, no model round.
		if strings.HasPrefix(req.Prompt, "/") {
			cmd, rest := req.Prompt, ""
			if i := strings.IndexAny(req.Prompt, " \t"); i > 0 {
				cmd, rest = req.Prompt[:i], strings.TrimSpace(req.Prompt[i+1:])
			}
			var out string
			switch cmd {
			case "/help":
				out = "Commands: /new [plan|act] — new session · /clear — clear history · " +
					"/plan — plan mode · /act — act mode · /compact — compress context · /help"
			case "/new":
				mode := sessions.ModeAct
				if rest == "plan" || rest == "act" {
					mode = sessions.Mode(rest)
				}
				if _, err := b.NewSession(mode); err == nil {
					out = "New " + strings.ToUpper(string(mode)) + " mode session started"
				} else {
					out = "error: " + err.Error()
				}
			case "/clear":
				b.ClearSession()
				out = "Session cleared — the model stopped and the history was wiped"
			case "/plan":
				out = modeMsg(b.SetMode(sessions.ModePlan), "switched to PLAN mode (read-only tools)")
			case "/act":
				out = modeMsg(b.SetMode(sessions.ModeAct), "switched to ACT mode (full tool set)")
			case "/compact":
				if n, err := b.CompactSession(r.Context()); err != nil {
					out = "compact: " + err.Error()
				} else {
					out = fmt.Sprintf("Context compacted (~%dk tokens freed)", n/1000)
				}
			default:
				out = "unknown command " + cmd + " — try /help"
			}
			flusher, _ := w.(http.Flusher)
			w.Header().Set("Content-Type", "application/x-ndjson")
			enc := json.NewEncoder(w)
			enc.Encode(ndEvent{Type: "command", Text: out})
			enc.Encode(ndEvent{Type: "done"})
			if flusher != nil {
				flusher.Flush()
			}
			return
		}

		flusher, ok := w.(http.Flusher)
		if !ok {
			http.Error(w, "streaming unsupported", 500)
			return
		}
		w.Header().Set("Content-Type", "application/x-ndjson")
		w.Header().Set("Cache-Control", "no-cache")

		enc := json.NewEncoder(w)
		writeEvent := func(ev ndEvent) {
			enc.Encode(ev)
			flusher.Flush()
		}

		ctx, cancel := context.WithDeadline(r.Context(), time.Now().Add(15*time.Minute))
		defer cancel()

		onEvent := func(ev agent.Event) {
			switch ev.Kind {
			case agent.TextDelta:
				writeEvent(ndEvent{Type: "delta", Text: ev.Text})
			case agent.ToolStart:
				writeEvent(ndEvent{Type: "tool_start", Tool: &ndTool{Name: ev.Tool.Name, Args: ev.Tool.Args}})
			case agent.ToolDone:
				writeEvent(ndEvent{Type: "tool_done", Tool: &ndTool{
					Name:         ev.Tool.Name,
					Args:         ev.Tool.Args,
					Output:       ev.Tool.Output,
					IsError:      ev.Tool.IsError,
					Duration:     ev.Tool.Duration.Milliseconds(),
					FilesChanged: ev.Tool.FilesChanged,
				}})
			case agent.Clarify:
				writeEvent(ndEvent{Type: "clarify", ClarifyID: ev.ClarifyID, Clarify: ev.Question})
			case agent.Error:
				writeEvent(ndEvent{Type: "error", Text: ev.Err.Error()})
			case agent.Done:
				writeEvent(ndEvent{Type: "done"})
			}
		}

		err := b.Run(ctx, withAttachments(req.Prompt, req.Attachments), onEvent)
		if err != nil {
			if errors.Is(err, app.ErrStopped) || ctx.Err() != nil {
				// Stopped (■, Shove, or the chat was switched/deleted).
				enc.Encode(ndEvent{Type: "stopped", Text: "stopped"})
			} else {
				enc.Encode(ndEvent{Type: "error", Text: err.Error()})
			}
			flusher.Flush()
		}
	}
}

// modeMsg reports a SetMode outcome as a slash-command result line.
func modeMsg(err error, okMsg string) string {
	if err != nil {
		return "error: " + err.Error()
	}
	return okMsg
}

