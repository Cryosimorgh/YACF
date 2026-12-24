// Command rimeforge is RimeForge's standalone coding agent.
//
// Usage:
//
//	rimeforge [prompt]            interactive web GUI (browser); -tui for the TUI
//	rimeforge -p "prompt"         one-shot: run the prompt and exit
package main

import (
	"context"
	"flag"
	"fmt"
	"os"
	"os/exec"
	"os/signal"
	"runtime"
	"time"

	"rimeforge-go/internal/agent"
	"rimeforge-go/internal/app"
	"rimeforge-go/internal/config"
	"rimeforge-go/internal/gui"
	"rimeforge-go/internal/llm"
	"rimeforge-go/internal/tools"
	"rimeforge-go/internal/ui"
)

func main() {
	fs := flag.NewFlagSet("rimeforge", flag.ExitOnError)
	provider := fs.String("provider", "", "LLM provider (default from config or openai)")
	model := fs.String("model", "", "model ID (default per provider)")
	workDir := fs.String("dir", "", "working directory for tools")
	baseURL := fs.String("base-url", "", "override the provider base URL")
	oneShot := fs.String("p", "", "run this prompt once and exit (non-interactive)")
	apiKey := fs.String("key", "", "API key (overrides config and legacy secrets)")
	guiMode := fs.Bool("gui", true, "interactive mode: launch the web GUI (default); use -gui=false -tui for the terminal TUI")
	tuiMode := fs.Bool("tui", false, "interactive mode: use the terminal TUI instead of the web GUI")
	guiPort := fs.Int("port", 0, "port for the web GUI (0 = pick a free port)")
	fs.Usage = func() {
		fmt.Fprintln(os.Stderr, "usage: rimeforge [flags] [prompt]")
		fs.PrintDefaults()
	}
	if err := fs.Parse(os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(2)
	}
	prompt := fs.Arg(0)
	if *oneShot != "" {
		prompt = *oneShot
	}

	cfg := config.Load()
	if *provider != "" {
		cfg.Provider = *provider
	}
	if *model != "" {
		cfg.Model = *model
	}
	if *workDir != "" {
		cfg.WorkDir = *workDir
	}
	if *baseURL != "" {
		cfg.BaseURL = *baseURL
	}
	if *apiKey != "" {
		cfg.APIKey = *apiKey
	}

	// Pick a provider that actually has a key, skipping empty ones.
	resolved := cfg.Resolve()
	if !resolved.IsReady() {
		if found := firstReadyProvider(cfg); found != nil {
			*cfg = *found
			resolved = found.Resolve()
		}
	}
	if !resolved.IsReady() {
		fmt.Fprintf(os.Stderr,
			"no API key found for provider %q.\n"+
				"Set %s, run `rimeforge --provider <id>`, or add it to ~/.rimeforge/config.json\n",
			resolved.ProviderID, config.EnvForProvider(resolved.ProviderID))
		os.Exit(1)
	}

	// Build the provider, tools, and system prompt.
	prov := llm.NewProvider(resolved.ProviderID, resolved.BaseURL, resolved.APIKey)
	reg := tools.NewRegistry()
	wd := cfg.EffectiveWorkDir()
	tools.RegisterFS(reg, wd)
	tools.RegisterShell(reg, wd)
	tools.RegisterWeb(reg)
	system := buildSystemPrompt(cfg)

	chatFn := func(ctx context.Context, opts *ui.Options, userPrompt string, onEvent func(agent.Event)) error {
		_, err := agent.Run(ctx, agent.RunRequest{
			Model:      opts.Model,
			System:     system,
			Prompt:     userPrompt,
			MaxTokens:  cfg.MaxTokens,
			Provider:   prov,
			Tools:      reg,
		}, onEvent)
		return err
	}

	opts := &ui.Options{
		ProviderID: resolved.ProviderID,
		Model:      resolved.Model,
		KeySource:  string(resolved.KeySource),
		WorkDir:    cfg.EffectiveWorkDir(),
	}

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	if prompt != "" {
		if err := runOneShot(ctx, chatFn, opts, prompt); err != nil {
			if ctx.Err() != nil {
				return
			}
			fmt.Fprintln(os.Stderr, "error:", err)
			os.Exit(1)
		}
		return
	}

	if !*guiMode || *tuiMode {
		if err := ui.Run(ctx, opts, chatFn); err != nil {
			fmt.Fprintln(os.Stderr, "error:", err)
			os.Exit(1)
		}
		return
	}

	if err := runGUI(ctx, *guiPort, cfg); err != nil {
		fmt.Fprintln(os.Stderr, "error:", err)
		os.Exit(1)
	}
}

// runGUI builds the application hub (sessions, tools, relay, settings) and
// serves the web GUI, opening the default browser. It blocks until Ctrl+C or
// the context is cancelled.
func runGUI(ctx context.Context, port int, cfg *config.Config) error {
	hub, err := app.NewWithConfig(ctx, cfg)
	if err != nil {
		return err
	}
	defer hub.Close()

	url, err := gui.Serve(ctx, port, hub)
	if err != nil {
		return err
	}
	snap := hub.Settings()
	fmt.Printf("RimeForge GUI ready: %s  (%s · %s · %s)\n", url, snap.Provider, snap.Model, snap.WorkDir)
	fmt.Printf("Ctrl+C in this window stops the server; closing the browser tab keeps it running.\n")
	_ = openBrowser(url)

	sig := make(chan os.Signal, 1)
	signal.Notify(sig, os.Interrupt)
	select {
	case <-ctx.Done():
	case s := <-sig:
		fmt.Fprintf(os.Stderr, "\nreceived %s — shutting down\n", s)
	}
	return nil
}

// openBrowser opens url in the default browser for the current OS.
func openBrowser(url string) error {
	switch runtime.GOOS {
	case "windows":
		return exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
	case "darwin":
		return exec.Command("open", url).Start()
	default:
		return exec.Command("xdg-open", url).Start()
	}
}

// firstReadyProvider returns the first configured provider (by ID order)
// that has a usable key, or nil.
func firstReadyProvider(cfg *config.Config) *config.Config {
	for _, id := range config.ProviderIDs {
		c := *cfg
		c.Provider = id
		if r := c.Resolve(); r.IsReady() {
			return &c
		}
	}
	return nil
}

// runOneShot runs a single prompt and prints the result to stdout.
func runOneShot(ctx context.Context, chat func(context.Context, *ui.Options, string, func(agent.Event)) error,
	opts *ui.Options, prompt string) error {
	deadline := time.Now().Add(10 * time.Minute)
	ctx, cancel := context.WithDeadline(ctx, deadline)
	defer cancel()
	err := chat(ctx, opts, prompt, func(ev agent.Event) {
		switch ev.Kind {
		case agent.TextDelta:
			fmt.Print(ev.Text)
		case agent.ToolStart:
			fmt.Fprintf(os.Stderr, "⚙ %s(%s)…\n", ev.Tool.Name, ev.Tool.Args)
		}
	})
	fmt.Println()
	return err
}

// buildSystemPrompt assembles the agent's system prompt from the environment.
func buildSystemPrompt(cfg *config.Config) string {
	wd := cfg.EffectiveWorkDir()
	gw, _ := os.UserHomeDir()
	return "You are RimeForge, an autonomous coding agent. You have tools available to you. " +
		"When a task requires information, ALWAYS call the appropriate tool instead of answering from memory, " +
		"and do not ask clarifying questions — just act. " +
		"Use the tools to inspect and modify files, run commands, and fetch web content. " +
		"Prefer small, verifiable edits; run builds/tests to confirm changes. " +
		"When you call a tool, its result is returned to you; use it to continue. " +
		"When the task is complete, give a concise summary of what changed.\n\n" +
		fmt.Sprintf("Environment:\n  working directory: %s\n  OS: %s\n  home: %s\n", wd, runtime.GOOS, gw)
}
