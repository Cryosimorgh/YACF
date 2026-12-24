// Package app is the hub behind the GUI: it owns live settings, session
// history, file tracking, plan/act mode, the clarify tool, and relay
// forwarding. One Hub backs one server; all methods are goroutine-safe.
package app

import (
	"context"
	"errors"
	"fmt"
	"os"
	"runtime"
	"sort"
	"strings"
	"sync"
	"time"

	"rimeforge-go/internal/agent"
	"rimeforge-go/internal/config"
	gitpkg "rimeforge-go/internal/git"
	"rimeforge-go/internal/llm"
	"rimeforge-go/internal/relay"
	"rimeforge-go/internal/sessions"
	"rimeforge-go/internal/tools"
)

// Snapshot is the GUI's view of the current configuration + state.
type Snapshot struct {
	Provider     string   `json:"provider"`
	Model        string   `json:"model"`
	BaseURL      string   `json:"baseUrl,omitempty"`
	APIKey       string   `json:"apiKey,omitempty"`
	WorkDir      string   `json:"workDir"`
	KeySource    string   `json:"keySource,omitempty"`
	Mode         string   `json:"mode"`
	RelayURL     string   `json:"relayUrl,omitempty"`
	RelayStatus  string   `json:"relayStatus"`
	Tools        []string `json:"tools"`
	AllTools     []string `json:"allTools"`
	MaxTokens    int      `json:"maxTokens"`
	SessionID    string   `json:"sessionId,omitempty"`
	SessionTitle string   `json:"sessionTitle,omitempty"`
	Messages     int      `json:"messages"`
	TokensEst    int      `json:"tokensEst"`
}

// SettingsPatch is a partial settings update from the GUI.
type SettingsPatch struct {
	Provider  *string
	Model     *string
	BaseURL   *string
	APIKey    *string
	WorkDir   *string
	Mode      *string
	RelayURL  *string
	Tools     []string // nil = keep; empty slice = all tools
	MaxTokens *int
}

// Hub is the application core behind the GUI.
type Hub struct {
	mu sync.Mutex

	cfg   *config.Config
	store *sessions.Store

	prov llm.Provider
	reg  *tools.Registry

	relay *relay.Client
	state relay.Status

	// Current session (in-memory; persisted through the store on each turn).
	cur *sessions.Session

	// appended holds the message transcript appended by the last turn,
	// used to persist the full conversation.
	appended []llm.Message

	// Pending clarify questions: question text -> answer channel.
	pendingMu sync.Mutex
	pending   map[string]chan string

	// The single live agent run: Stop() cancels its context; Steer()
	// queues a mid-turn steering message. runToken distinguishes runs.
	runMu     sync.Mutex
	runToken  int
	runCtx    context.Context
	runSteer  chan string
	runCancel context.CancelFunc
}

// ErrStopped is returned by Run when the turn was cancelled (Stop() or a
// session switch) rather than failing.
var ErrStopped = errors.New("run stopped")

// planToolNames are the read-only tools permitted in plan mode; act mode
// exposes the full registry.
var planToolNames = []string{"clarify", "list_dir", "read_file", "search_files", "web_fetch", "web_search"}

// New builds a Hub from on-disk config and opens the session store.
func New(ctx context.Context) (*Hub, error) {
	return NewWithConfig(ctx, config.Load())
}

// NewWithConfig builds a Hub from an already-loaded (and possibly CLI-overridden)
// config, opening the session store against it.
func NewWithConfig(ctx context.Context, cfg *config.Config) (*Hub, error) {
	store, err := sessions.Open()
	if err != nil {
		return nil, err
	}
	h := &Hub{
		cfg:     cfg,
		store:   store,
		pending: map[string]chan string{},
	}
	h.rebuild()
	h.ensureSession()
	h.startRelay(ctx)
	return h, nil
}

// Close stops the relay connection.
func (h *Hub) Close() {
	h.mu.Lock()
	rc := h.relay
	h.mu.Unlock()
	if rc != nil {
		rc.Close()
	}
}

// rebuild constructs the provider and tool registry from the current config.
// Callers hold h.mu.
func (h *Hub) rebuild() {
	resolved := h.cfg.Resolve()
	h.prov = llm.NewProvider(resolved.ProviderID, resolved.BaseURL, resolved.APIKey)
	reg := tools.NewRegistry()
	wd := h.cfg.EffectiveWorkDir()
	tools.RegisterAll(reg, wd, h.Ask)
	h.reg = reg
}

// ensureSession creates a fresh empty session if none is current.
// Callers hold h.mu.
func (h *Hub) ensureSession() {
	if h.cur != nil {
		return
	}
	mode := h.cfg.DefaultMode
	if mode == "" {
		mode = string(sessions.ModeAct)
	}
	ses, err := h.store.Create(sessions.Mode(mode))
	if err == nil {
		h.cur = ses
	}
}

// startRelay connects the relay client when a URL is configured.
// Callers hold h.mu.
func (h *Hub) startRelay(ctx context.Context) {
	if h.cfg.RelayURL == "" {
		h.state = relay.Disconnected
		h.relay = nil
		return
	}
	client, err := relay.Connect(ctx, h.cfg.RelayURL, func(s relay.Status) {
		h.mu.Lock()
		h.state = s
		h.mu.Unlock()
	})
	if err != nil {
		h.state = relay.Disconnected
		return
	}
	h.relay = client
	h.state = relay.Connecting
}

// UpdateSettings applies a partial settings patch, persists it, and rebuilds
// the provider / tools / relay so the change takes effect immediately.
func (h *Hub) UpdateSettings(ctx context.Context, p SettingsPatch) error {
	h.mu.Lock()
	if p.Provider != nil {
		h.cfg.Provider = strings.TrimSpace(*p.Provider)
	}
	if p.Model != nil {
		h.cfg.Model = strings.TrimSpace(*p.Model)
	}
	if p.BaseURL != nil {
		h.cfg.BaseURL = strings.TrimSpace(*p.BaseURL)
	}
	if p.APIKey != nil {
		h.cfg.APIKey = strings.TrimSpace(*p.APIKey)
	}
	if p.WorkDir != nil {
		h.cfg.WorkDir = strings.TrimSpace(*p.WorkDir)
	}
	if p.MaxTokens != nil {
		h.cfg.MaxTokens = *p.MaxTokens
	}
	if p.Mode != nil {
		h.cfg.DefaultMode = *p.Mode
		if h.cur != nil {
			h.cur.Mode = sessions.Mode(*p.Mode)
		}
	}
	if p.Tools != nil {
		h.cfg.Tools = p.Tools
	}
	oldRelay := h.cfg.RelayURL
	if p.RelayURL != nil {
		h.cfg.RelayURL = strings.TrimSpace(*p.RelayURL)
	}
	if err := h.cfg.Save(); err != nil {
		h.mu.Unlock()
		return err
	}
	h.rebuild()
	if h.cfg.RelayURL != oldRelay {
		h.rebuildRelay(ctx)
	}
	h.mu.Unlock()
	return nil
}

// rebuildRelay (re)connects the relay per the current config URL.
// Callers hold h.mu.
func (h *Hub) rebuildRelay(ctx context.Context) {
	if h.relay != nil {
		h.relay.Close()
		h.relay = nil
	}
	h.startRelay(ctx)
}

// Sessions lists persisted sessions, newest first.
func (h *Hub) Sessions() []sessions.Info {
	return h.store.List()
}

// OpenSession loads a session into the active slot, stopping any live run
// (switching or deleting the chat always stops the model).
func (h *Hub) OpenSession(id string) error {
	h.Stop()
	ses, err := h.store.Load(id)
	if err != nil {
		return err
	}
	h.mu.Lock()
	h.cur = ses
	h.mu.Unlock()
	return nil
}

// NewSession starts a fresh empty session in the given mode, stopping the
// live run.
func (h *Hub) NewSession(mode sessions.Mode) (*sessions.Session, error) {
	h.Stop()
	ses, err := h.store.Create(mode)
	if err != nil {
		return nil, err
	}
	h.mu.Lock()
	h.cur = ses
	h.mu.Unlock()
	return ses, nil
}

// DeleteSession removes a persisted session and stops the live run when the
// deleted session was active.
func (h *Hub) DeleteSession(id string) error {
	h.Stop()
	err := h.store.Delete(id)
	h.mu.Lock()
	if err == nil && h.cur != nil && h.cur.ID == id {
		h.cur = nil
		h.ensureSession()
	}
	h.mu.Unlock()
	return err
}

// SetMode switches the current session's plan/act mode.
func (h *Hub) SetMode(mode sessions.Mode) error {
	if mode != sessions.ModePlan && mode != sessions.ModeAct {
		return fmt.Errorf("unknown mode %q", mode)
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	h.ensureSession()
	h.cur.Mode = mode
	h.cfg.DefaultMode = string(mode)
	return h.cfg.Save()
}

// Models lists the model catalog of the current provider (best-effort).
func (h *Hub) Models(ctx context.Context) []string {
	h.mu.Lock()
	p := h.prov
	h.mu.Unlock()
	if lm, ok := p.(interface {
		ListModels(context.Context) ([]string, error)
	}); ok {
		list, _ := lm.ListModels(ctx)
		sort.Strings(list)
		return list
	}
	return nil
}

// Ask implements tools.AskFn: it parks the turn until the GUI answers.
func (h *Hub) Ask(ctx context.Context, q tools.Question) (string, error) {
	key := q.Question
	h.pendingMu.Lock()
	if ch, ok := h.pending[key]; ok {
		h.pendingMu.Unlock()
		select {
		case ans := <-ch:
			return ans, nil
		case <-ctx.Done():
			return "", ctx.Err()
		}
	}
	ch := make(chan string, 1)
	h.pending[key] = ch
	h.pendingMu.Unlock()
	defer func() {
		h.pendingMu.Lock()
		if h.pending[key] == ch {
			delete(h.pending, key)
		}
		h.pendingMu.Unlock()
	}()
	select {
	case ans := <-ch:
		return ans, nil
	case <-ctx.Done():
		return "", ctx.Err()
	}
}

// Answer delivers a GUI answer to a pending clarify question (true if a
// waiter was woken).
func (h *Hub) Answer(question, answer string) bool {
	h.pendingMu.Lock()
	ch, ok := h.pending[question]
	h.pendingMu.Unlock()
	if !ok {
		return false
	}
	select {
	case ch <- answer:
		return true
	default:
		return false
	}
}

// CurrentSession returns a copy of the active session (nil-safe).
func (h *Hub) CurrentSession() *sessions.Session {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.cur == nil {
		return nil
	}
	cp := *h.cur
	cp.Messages = append([]llm.Message(nil), h.cur.Messages...)
	return &cp
}

// RelayStatus reports the relay connection state.
func (h *Hub) RelayStatus() relay.Status {
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.state
}

// Stop cancels the live agent run (if any); the turn ends immediately.
func (h *Hub) Stop() {
	h.runMu.Lock()
	defer h.runMu.Unlock()
	if h.runCancel != nil {
		h.runCancel()
	}
}

// Steer queues a steering message for the live run; the agent folds it in
// after the next tool round. Returns false when no run is in flight.
func (h *Hub) Steer(msg string) bool {
	h.runMu.Lock()
	defer h.runMu.Unlock()
	if h.runSteer == nil {
		return false
	}
	select {
	case h.runSteer <- msg:
		return true
	default:
		return false
	}
}

// ClearSession stops the live run and wipes the current session's history.
func (h *Hub) ClearSession() {
	h.Stop()
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.cur != nil {
		h.cur.Messages = nil
		h.cur.Files = map[string]*sessions.FileStatus{}
	}
}

// CompactSession summarizes the older messages of the current session into a
// single context message (real context compression). Returns tokens freed.
func (h *Hub) CompactSession(ctx context.Context) (int, error) {
	h.mu.Lock()
	prov := h.prov
	resolved := h.cfg.Resolve()
	ses := h.cur
	h.mu.Unlock()
	if ses == nil || len(ses.Messages) == 0 {
		return 0, fmt.Errorf("nothing to compact — the session is empty")
	}

	cut := len(ses.Messages)
	if cut > 2 {
		cut -= 2 // keep the last exchange verbatim
	}
	if cut < 1 {
		cut = len(ses.Messages)
	}
	head, tail := ses.Messages[:cut], ses.Messages[cut:]

	var sb strings.Builder
	sb.WriteString("Summarize this coding-agent conversation so far as terse bullets: task, decisions, files touched, open items. Keep under 500 words.\n\n")
	for i, m := range head {
		if len(m.Text) > 0 {
			t := m.Text
			if len(t) > 400 {
				t = t[:400] + "…"
			}
			fmt.Fprintf(&sb, "[%d] %s: %s\n", i, m.Role, t)
		}
		for _, tc := range m.ToolCalls {
			fmt.Fprintf(&sb, "[%d] tool %s(%s)\n", i, tc.Name, string(tc.Args))
		}
		for _, tr := range m.ToolResults {
			o := tr.Output
			if len(o) > 200 {
				o = o[:200] + "…"
			}
			fmt.Fprintf(&sb, "[%d] result %s: %s\n", i, tr.Name, o)
		}
	}

	compactCtx, cancel := context.WithTimeout(ctx, 90*time.Second)
	defer cancel()
	events := make(chan llm.StreamEvent, 8)
	prov.Stream(compactCtx, llm.StreamRequest{
		Model:       resolved.Model,
		MaxTokens:   1500,
		System:      "You compress coding-agent transcripts. Output only the summary.",
		Messages:    []llm.Message{{Role: llm.RoleUser, Text: sb.String()}},
	}, events)

	var summary string
	for ev := range events {
		switch ev.Kind {
		case llm.EventDone:
			summary = ev.Text
		case llm.EventError:
			return 0, ev.Err
		}
	}
	if strings.TrimSpace(summary) == "" {
		return 0, fmt.Errorf("compaction produced no summary")
	}

	before, after := len(sb.String()), len(summary)
	compacted := append([]llm.Message{{Role: llm.RoleUser,
		Text: "CONTEXT SUMMARY (compacted history of this session — treat as established context): " + summary}}, tail...)

	h.mu.Lock()
	if h.cur == ses {
		h.cur.Messages = compacted
		if err := h.store.Save(ses); err != nil {
			h.mu.Unlock()
			return 0, err
		}
	}
	h.mu.Unlock()
	_ = before
	return (after - before) / 4, nil // rough tokens (chars/4)
}

// GitClient returns a git client rooted at the effective work directory.
func (h *Hub) GitClient() *gitpkg.Client {
	h.mu.Lock()
	wd := h.cfg.EffectiveWorkDir()
	h.mu.Unlock()
	return &gitpkg.Client{WorkDir: wd}
}

// GitStatus / GitDiff / GitAction expose the git change panel to the GUI.
func (h *Hub) GitStatus() (*gitpkg.Status, error) {
	return h.GitClient().Status()
}

func (h *Hub) GitDiff(path string, staged bool) (string, error) {
	return h.GitClient().Diff(path, staged)
}

func (h *Hub) GitAction(action, path, message string) (string, error) {
	return h.GitClient().Action(action, path, message)
}

// Settings returns the current snapshot.
func (h *Hub) Settings() Snapshot {
	h.mu.Lock()
	defer h.mu.Unlock()
	resolved := h.cfg.Resolve()
	allTools := h.reg.Names()
	enabled := h.cfg.Tools
	if len(enabled) == 0 {
		enabled = allTools
	}
	sid, title, mode := "", "", h.cfg.DefaultMode
	msgCount, tokens := 0, 0
	if h.cur != nil {
		sid, title, mode = h.cur.ID, h.cur.Title, string(h.cur.Mode)
		msgCount = len(h.cur.Messages)
		for _, m := range h.cur.Messages {
			tokens += len(m.Text) / 4
			for _, tc := range m.ToolCalls {
				tokens += len(tc.Args) / 4
			}
		}
	}
	return Snapshot{
		Provider:     resolved.ProviderID,
		Model:        resolved.Model,
		BaseURL:      h.cfg.BaseURL,
		APIKey:       h.cfg.APIKey,
		WorkDir:      h.cfg.EffectiveWorkDir(),
		KeySource:    string(resolved.KeySource),
		Mode:         mode,
		RelayURL:     h.cfg.RelayURL,
		RelayStatus:  h.state.String(),
		Tools:        enabled,
		AllTools:     allTools,
		MaxTokens:    resolved.MaxTokens,
		SessionID:    sid,
		SessionTitle: title,
		Messages:     msgCount,
		TokensEst:    tokens,
	}
}

// Run executes one user turn on the current session: it appends the prompt,
// drives the agent loop (plan/act filtered tools + mode instructions),
// records file tracking, forwards events to the relay, and persists the
// session afterwards. The run is registered as the live run: Stop()
// cancels it and Steer() feeds it mid-turn. If cancelled, it returns
// ErrStopped (after persisting whatever the turn produced).
func (h *Hub) Run(ctx context.Context, prompt string, onEvent func(agent.Event)) error {
	runCtx, cancelRun := context.WithCancel(ctx)
	steer := make(chan string, 8)
	h.runMu.Lock()
	h.runToken++
	tok := h.runToken
	h.runCtx, h.runCancel, h.runSteer = runCtx, cancelRun, steer
	h.runMu.Unlock()
	defer func() {
		h.runMu.Lock()
		if h.runToken == tok {
			h.runCtx, h.runCancel, h.runSteer = nil, nil, nil
		}
		h.runMu.Unlock()
	}()

	h.mu.Lock()
	h.ensureSession()
	ses := h.cur
	mode := ses.Mode
	prov := h.prov
	reg := h.reg
	resolved := h.cfg.Resolve()
	h.mu.Unlock()

	// Mode-specific tool filtering: plan mode is read-only; act mode honors
	// the user's enabled-tools list (empty = all tools).
	var toolDefs []llm.ToolDef
	if mode == sessions.ModePlan {
		toolDefs = reg.Filter(planToolNames).Definitions()
	} else if len(h.cfg.Tools) > 0 {
		toolDefs = reg.Filter(h.cfg.Tools).Definitions()
	}
	system := buildSystemPrompt(resolved.ProviderID, resolved.Model, h.cfg.EffectiveWorkDir(), mode)

	// Run the turn; persist the full conversation into the session.
	turnStart := time.Now()
	err := h.runTurn(runCtx, runParams{
		prov:   prov,
		mode:   mode,
		tools:  reg,
		defs:   toolDefs,
		system: system,
		model:  resolved.Model,
		maxTok: resolved.MaxTokens,
	}, prompt, ses, onEvent)

	// Persist session + file tracking.
	h.mu.Lock()
	if h.appended != nil {
		ses.Messages = h.appended
	}
	ses.WorkDir = h.cfg.EffectiveWorkDir()
	if ses.Mode != mode {
		ses.Mode = mode
	}
	saveErr := h.store.Save(ses)
	h.mu.Unlock()
	h.forwardRelay("turn_done", map[string]any{"ms": time.Since(turnStart).Milliseconds()})
	if saveErr != nil {
		return saveErr
	}
	if err != nil && runCtx.Err() == context.Canceled {
		return ErrStopped
	}
	return err
}

// runParams bundles the inputs a turn needs, captured under the Hub lock.
type runParams struct {
	prov   llm.Provider
	mode   sessions.Mode
	tools  *tools.Registry
	defs   []llm.ToolDef
	system string
	model  string
	maxTok int
}

// steerChan returns the current live steering channel (nil-safe).
func (h *Hub) steerChan() chan string {
	h.runMu.Lock()
	defer h.runMu.Unlock()
	return h.runSteer
}

// runTurn drives one agent turn and records side effects: full message
// history (via agent.Run's HistoryOut), file tracking, and relay forwarding.
func (h *Hub) runTurn(ctx context.Context, p runParams, prompt string, ses *sessions.Session, onEvent func(agent.Event)) error {
	history := append([]llm.Message(nil), ses.Messages...)
	out := append([]llm.Message(nil), history...)

	h.mu.Lock()
	h.appended = out
	h.mu.Unlock()

	wrapped := func(ev agent.Event) {
		onEvent(ev)
		h.onAgentEvent(ev, ses)
	}

	_, err := agent.Run(ctx, agent.RunRequest{
		Model:      p.model,
		System:     p.system,
		History:    history,
		Prompt:     prompt,
		MaxTokens:  p.maxTok,
		Provider:   p.prov,
		Tools:      p.tools,
		ToolsDef:   p.defs,
		HistoryOut: &out,
		Steer:      h.steerChan(),
	}, wrapped)

	h.mu.Lock()
	h.appended = out
	h.mu.Unlock()
	return err
}

// onAgentEvent forwards interesting events to the relay and records the
// files a tool touched into the session's file-tracking map.
func (h *Hub) onAgentEvent(ev agent.Event, ses *sessions.Session) {
	switch ev.Kind {
	case agent.ToolDone:
		if ev.Tool != nil && len(ev.Tool.FilesChanged) > 0 {
			h.recordFiles(ses, ev.Tool)
			h.forwardRelay("files", map[string]any{
				"tool":  ev.Tool.Name,
				"files": ev.Tool.FilesChanged,
			})
		}
	case agent.Clarify:
		h.forwardRelay("clarify", map[string]any{"question": string(ev.Question)})
	case agent.Error:
		h.forwardRelay("error", map[string]any{"text": ev.Err.Error()})
	}
}

// recordFiles merges a tool's touched files into the session's tracking
// map with a status derived from the tool kind.
func (h *Hub) recordFiles(ses *sessions.Session, ti *agent.ToolInfo) {
	status := "modified"
	switch ti.Name {
	case "read_file":
		status = "read"
	case "write_file":
		status = "created"
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	now := time.Now().UnixMilli()
	for _, f := range ti.FilesChanged {
		if _, ok := ses.Files[f]; !ok {
			ses.Files[f] = &sessions.FileStatus{Status: status, At: now}
			continue
		}
		ses.Files[f].Status = status
		ses.Files[f].At = now
	}
}

// forwardRelay sends a relay event for the current session, if the relay
// is running.
func (h *Hub) forwardRelay(typ string, data map[string]any) {
	h.mu.Lock()
	rc := h.relay
	sid := ""
	if h.cur != nil {
		sid = h.cur.ID
	}
	h.mu.Unlock()
	if rc == nil || sid == "" {
		return
	}
	rc.Send(relay.Event{Type: typ, Session: sid, Data: data})
}

// buildSystemPrompt assembles the agent's system prompt: agent identity,
// mode instructions (plan = inspect + plan only, act = implement), and the
// environment block.
func buildSystemPrompt(provider, model, workDir string, mode sessions.Mode) string {
	home, _ := os.UserHomeDir()
	modeNote := ""
	switch mode {
	case sessions.ModePlan:
		modeNote = "You are in PLAN mode: investigate thoroughly with your read-only tools " +
			"(list_dir, read_file, search_files, web_fetch, web_search, clarify), then present a " +
			"concrete step-by-step plan of the changes you would make. Do NOT modify files or run " +
			"state-changing commands; the user will switch to Act mode to implement.\n\n"
	case sessions.ModeAct:
		modeNote = "You are in ACT mode: implement the work directly. Prefer small, verifiable " +
			"edits; run builds or tests to confirm changes. When the task is complete, give a " +
			"concise summary of what changed.\n\n"
	}
	return "You are RimeForge, an autonomous coding agent. You have tools available to you. " +
		"When a task requires information, ALWAYS call the appropriate tool instead of answering " +
		"from memory. Use the tools to inspect and modify files, run commands, and fetch web " +
		"content. When you call a tool, its result is returned to you; use it to continue. " +
		"Use the clarify tool when the request is ambiguous and the decision materially changes " +
		"the work.\n\n" +
		modeNote +
		fmt.Sprintf("Environment:\n  provider: %s\n  model: %s\n  working directory: %s\n  OS: %s\n  home: %s\n",
			provider, model, workDir, runtime.GOOS, home)
}

