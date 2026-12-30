package main

import (
	"bufio"
	"context"
	_ "embed"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"os/signal"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"

	"rimeforge-remote/internal/agent"
)

var version = "0.1.0-dev"

//go:embed THIRD_PARTY_NOTICES.txt
var notices string

// Built-in commands for ghost suggestions
var builtinCommands = []string{
	"/workspace", "/new", "/history", "/resume", "/show", "/continue",
	"/profiles", "/profile", "/add", "/models", "/model",
	"/context", "/max-tokens", "/plan", "/act",
	"/checkpoints", "/restore", "/favorites", "/favorite", "/search",
	"/shove", "/cancel", "/reason", "/clarify", "/ac",
	"/usage", "/diff", "/events",
	"/menu", "/m", "/help", "/exit", "exit", "quit",
}

// SuggestCommands returns commands that match the prefix
func SuggestCommands(prefix string) []string {
	if prefix == "" || prefix[0] != '/' {
		return nil
	}
	var matches []string
	for _, cmd := range builtinCommands {
		if strings.HasPrefix(cmd, prefix) {
			matches = append(matches, cmd)
		}
	}
	sort.Strings(matches)
	return matches
}

type input struct {
	r      *bufio.Reader
	editor *listEditor
}

func (i input) read() (string, error) {
	// Use the interactive line editor when both stdin/stdout are consoles.
	if i.editor != nil {
		return i.editor.readLine()
	}
	s, e := i.r.ReadString('\n')
	if len(s) > 0 {
		return strings.TrimRight(s, "\r\n"), nil
	}
	return "", e
}
func (i input) ask(label, def string) (string, error) {
	fmt.Printf("%s", label)
	if def != "" {
		fmt.Printf(" [%s]", def)
	}
	fmt.Print(": ")
	s, e := i.read()
	if e != nil {
		return "", e
	}
	s = strings.TrimSpace(s)
	if s == "" {
		s = def
	}
	return s, nil
}
func (i input) secret() (string, error) {
	if key := os.Getenv("RIMEFORGE_API_KEY"); key != "" {
		return key, nil
	}
	fmt.Print("API/access key (blank if not required): ")
	// On Windows, term.ReadPassword can fail silently in certain console modes
	// (especially when double-clicked from Explorer). Use regular input instead.
	// The key will be visible while typing, but at least the setup won't break.
	return i.read()
}
func setup(i input, store *agent.Store, name string) (agent.Profile, error) {
	var p agent.Profile
	var e error
	if name == "" {
		name, e = i.ask("Profile name", "local")
		if e != nil {
			return p, e
		}
	}
	kind, e := i.ask("Connection: 1 direct API, 2 RimeForge relay", "1")
	if e != nil {
		return p, e
	}
	if kind != "1" && kind != "2" {
		return p, errors.New("choose 1 or 2")
	}
	p.Name = name
	p.Relay = kind == "2"
	def := "http://127.0.0.1:1234/v1"
	if p.Relay {
		def = ""
	}
	p.BaseURL, e = i.ask("API or relay address", def)
	if e != nil {
		return p, e
	}
	p.Key, e = i.secret()
	if e != nil {
		return p, e
	}
	p.Context = 16384
	p.MaxTokens = 4096
	c, e := agent.NewClient(p)
	if e != nil {
		return p, e
	}
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	models, e := c.Models(ctx)
	if e != nil {
		fmt.Println("Model discovery unavailable:", e)
	} else {
		for n, m := range models {
			fmt.Printf("%d. %s\n", n+1, m)
		}
	}
	choice, e := i.ask("Model number or exact ID", "")
	if e != nil {
		return p, e
	}
	if n, err := strconv.Atoi(choice); err == nil && n >= 1 && n <= len(models) {
		choice = models[n-1]
	}
	if choice == "" {
		return p, errors.New("model is required")
	}
	p.Model = choice
	window, e := i.ask("Model context tokens", "16384")
	if e != nil {
		return p, e
	}
	p.Context, e = strconv.Atoi(window)
	if e != nil || p.Context < 2048 {
		return p, errors.New("context must be at least 2048")
	}
	p.MaxTokens = min(4096, p.Context/4)
	return p, store.SaveProfile(p)
}
func selectProfile(ps []agent.Profile, name string) (agent.Profile, bool) {
	if name == "" && len(ps) > 0 {
		return ps[0], true
	}
	for _, p := range ps {
		if p.Name == name {
			return p, true
		}
	}
	return agent.Profile{}, false
}
// ANSI color codes and styling
const (
	colorReset     = "\033[0m"
	colorBold      = "\033[1m"
	colorDim       = "\033[2m"
	colorItalic    = "\033[3m"
	colorUnderline = "\033[4m"
	colorBlink     = "\033[5m"
	colorReverse   = "\033[7m"

	colorBlack   = "\033[30m"
	colorRed     = "\033[31m"
	colorGreen   = "\033[32m"
	colorYellow  = "\033[33m"
	colorBlue    = "\033[34m"
	colorMagenta = "\033[35m"
	colorCyan    = "\033[36m"
	colorWhite   = "\033[37m"

	colorBgBlack   = "\033[40m"
	colorBgRed     = "\033[41m"
	colorBgGreen   = "\033[42m"
	colorBgYellow  = "\033[43m"
	colorBgBlue    = "\033[44m"
	colorBgMagenta = "\033[45m"
	colorBgCyan    = "\033[46m"
	colorBgWhite   = "\033[47m"
)

// Style helpers
func bold(s string) string      { return colorBold + s + colorReset }
func dim(s string) string       { return colorDim + s + colorReset }
func italic(s string) string    { return colorItalic + s + colorReset }
func underline(s string) string { return colorUnderline + s + colorReset }
func cyan(s string) string      { return colorCyan + s + colorReset }
func green(s string) string     { return colorGreen + s + colorReset }
func yellow(s string) string    { return colorYellow + s + colorReset }
func red(s string) string       { return colorRed + s + colorReset }
func blue(s string) string      { return colorBlue + s + colorReset }
func magenta(s string) string   { return colorMagenta + s + colorReset }
func white(s string) string     { return colorWhite + s + colorReset }

// Modern TUI panel helpers
func panel(title string, content string) string {
	lines := strings.Split(content, "\n")
	result := "\n"
	result += cyan("  ╭─ ") + bold(title) + cyan(" " + strings.Repeat("─", 58-len(title)) + "─╮\n")
	for _, line := range lines {
		if line == "" {
			result += cyan("  │") + strings.Repeat(" ", 62) + cyan("│\n")
		} else {
			padding := 60 - len(line)
			if padding < 0 {
				padding = 0
			}
			result += cyan("  │ ") + line + strings.Repeat(" ", padding) + cyan(" │\n")
		}
	}
	result += cyan("  ╰─ " + strings.Repeat("─", 60) + "─╯\n")
	return result
}

func statusBar(workspace, session, model string, plan bool) string {
	mode := green("ACT")
	if plan {
		mode = yellow("PLAN")
	}
	return dim("  ") + white("⬢") + dim(" ") + white(filepath.Base(workspace)) + dim(" │ ") + 
		white("◉") + dim(" Session ") + white(session) + dim(" │ ") + 
		white("⚡") + dim(" ") + white(model) + dim(" │ ") + 
		white("◆") + dim(" ") + mode
}

func help() {
	fmt.Println()
	fmt.Println(cyan(bold("  ╔═══════════════════════════════════════════════════════════════╗")))
	fmt.Println(cyan(bold("  ║")) + white(bold("                         RimeForge                                  ")) + cyan(bold("║")))
	fmt.Println(cyan(bold("  ║")) + dim("                    Project-aware coding agent                             ") + cyan(bold("║")))
	fmt.Println(cyan(bold("  ╚═══════════════════════════════════════════════════════════════╝")))
	fmt.Println()
	
	fmt.Println(bold("  ⚡ QUICK START"))
	fmt.Println(dim("     /menu          ") + "Interactive menu for common tasks")
	fmt.Println(dim("     Tab            ") + "Auto-complete commands")
	fmt.Println()
	
	fmt.Println(bold("  🏠 CORE COMMANDS"))
	fmt.Println(dim("     /workspace PATH ") + "Open a different project directory")
	fmt.Println(dim("     /new            ") + "Start a new session")
	fmt.Println(dim("     /history        ") + "List workspace sessions")
	fmt.Println(dim("     /resume ID      ") + "Load a session; /continue resumes last turn")
	fmt.Println(dim("     /show           ") + "Show persisted conversation")
	fmt.Println()
	
	fmt.Println(bold("  👤 PROFILE & MODELS"))
	fmt.Println(dim("     /profiles       ") + "List profiles; /profile NAME switches")
	fmt.Println(dim("     /add            ") + "Add or update a direct/relay profile")
	fmt.Println(dim("     /models         ") + "Discover models; /model ID selects one")
	fmt.Println(dim("     /context N      ") + "Set model context size")
	fmt.Println(dim("     /max-tokens N   ") + "Set maximum output tokens")
	fmt.Println()
	
	fmt.Println(bold("  🎯 MODES & EXECUTION"))
	fmt.Println(dim("     /plan           ") + "Switch to plan mode (read-only)")
	fmt.Println(dim("     /act            ") + "Switch to act mode (execution)")
	fmt.Println(dim("     /shove TEXT     ") + "Steer at next model boundary")
	fmt.Println(dim("     /cancel         ") + "Cancel current generation")
	fmt.Println()
	
	fmt.Println(bold("  📚 SESSION MANAGEMENT"))
	fmt.Println(dim("     /favorites      ") + "Show favorited sessions")
	fmt.Println(dim("     /favorite ID    ") + "Toggle favorite status")
	fmt.Println(dim("     /search QUERY   ") + "Search sessions by text")
	fmt.Println(dim("     /reason         ") + "List reasoning pages; /reason ID opens one")
	fmt.Println()
	
	fmt.Println(bold("  🔧 ADVANCED"))
	fmt.Println(dim("     /checkpoints    ") + "List workspace checkpoints")
	fmt.Println(dim("     /restore HASH   ") + "Restore to checkpoint")
	fmt.Println(dim("     /clarify TEXT   ") + "Rewrite a draft, without executing")
	fmt.Println(dim("     /ac TEXT        ") + "Generate acceptance criteria")
	fmt.Println(dim("     /help           ") + "Show this help")
	fmt.Println(dim("     /exit           ") + "Quit")
	fmt.Println()
	
	fmt.Println(bold("  ✨ READY TO START. ") + dim("Type a message or /menu for interactive options."))
	fmt.Println()
}
func main() {
	if e := run(); e != nil {
		fmt.Fprintln(os.Stderr, "RimeForge:", e)
		// Pause so the error is visible. When double-clicked in Explorer,
		// the console window would otherwise close instantly.
		fmt.Fprintln(os.Stderr, "\nPress Enter to close...")
		bufio.NewReader(os.Stdin).ReadString('\n')
		os.Exit(1)
	}
}
func run() error {
	enableVirtualTerminal()
	dir, e := os.Getwd()
	if e != nil {
		return e
	}
	home, e := os.UserHomeDir()
	if e != nil {
		return e
	}
	workspace := flag.String("workspace", dir, "Project directory")
	data := flag.String("data", filepath.Join(home, ".rimeforge", "go"), "Native agent data directory")
	name := flag.String("profile", "", "Saved profile name")
	base := flag.String("base-url", "", "API/relay address (optional noninteractive setup)")
	model := flag.String("model", "", "Model ID")
	relay := flag.Bool("relay", false, "Use relay pairing/access key")
	window := flag.Int("context", 16384, "Model context tokens for new profile")
	output := flag.Int("max-tokens", 4096, "Output tokens for new profile")
	prompt := flag.String("prompt", "", "Run one task and quit (writes require interactive approval)")
	plan := flag.Bool("plan", false, "Begin in read-only planning mode")
	ver := flag.Bool("version", false, "Print version")
	licenses := flag.Bool("licenses", false, "Print bundled license notices")
	flag.Parse()
	if *licenses {
		fmt.Print(notices)
		return nil
	}
	if *ver {
		fmt.Println("RimeForge Go", version)
		return nil
	}
	ws, e := agent.NewWorkspace(*workspace)
	if e != nil {
		return e
	}
	ws.Plan = *plan
	store, e := agent.OpenStore(*data)
	if e != nil {
		return e
	}
	defer store.Close()
	in := input{r: bufio.NewReader(os.Stdin)}
	if terminal() {
		in.editor = newLineEditor()
	}
	profiles, e := store.Profiles()
	if e != nil {
		return e
	}
	p, found := selectProfile(profiles, *name)
	if *base != "" {
		p = agent.Profile{Name: *name, BaseURL: *base, Key: os.Getenv("RIMEFORGE_API_KEY"), Model: *model, Relay: *relay, Context: *window, MaxTokens: *output}
		if p.Name == "" {
			p.Name = "default"
		}
		if p.Model == "" {
			return errors.New("--model required with --base-url")
		}
		if _, e = agent.NewClient(p); e != nil {
			return e
		}
		if p.Context < 2048 || p.MaxTokens < 1 || p.MaxTokens >= p.Context-1000 {
			return errors.New("invalid context/output budget")
		}
		if e = store.SaveProfile(p); e != nil {
			return e
		}
		found = true
	}
	if !found {
		if *prompt != "" {
			return errors.New("configure a profile first or supply --base-url and --model")
		}
		p, e = setup(in, store, *name)
		if e != nil {
			return e
		}
	}
	if *model != "" {
		p.Model = *model
	}
	client, e := agent.NewClient(p)
	if e != nil {
		return e
	}
	sessions, e := store.Sessions(ws.Root)
	if e != nil {
		return e
	}
	var session int64
	if len(sessions) > 0 && *prompt == "" {
		session = sessions[0].ID
	} else {
		session, e = store.NewSession(ws.Root, "New task")
	}
	if e != nil {
		return e
	}
	// Print enhanced startup banner
	fmt.Println()
	fmt.Println(cyan(bold("  RimeForge ")) + dim("v"+version))
	fmt.Println(dim("  ──────────────────────────────────────────────────────────"))
	fmt.Printf("  %s %s\n", green("●"), bold(p.Name))
	fmt.Printf("  %s %s\n", dim("Model:"), p.Model)
	fmt.Printf("  %s %s\n", dim("Workspace:"), ws.Root)
	fmt.Printf("  %s %d\n", dim("Session:"), session)
	modeStr := yellow("[PLAN]")
	if !ws.Plan {
		modeStr = green("[ACT]")
	}
	fmt.Printf("  %s %s\n", dim("Mode:"), modeStr)
	fmt.Println(dim("  ──────────────────────────────────────────────────────────"))
	fmt.Println()
	runner := func(shoves <-chan string) *agent.Runner {
		return &agent.Runner{Store: store, Workspace: ws, Client: client, ContextWindow: p.Context, Shoves: shoves, Text: func(s string) error { fmt.Print(s); return nil }, Status: func(s string) { fmt.Println("\n" + s) }}
	}
	if *prompt != "" {
		ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
		defer stop()
		ws.Approve = func(context.Context, string) bool { return false }
		e = runner(nil).Run(ctx, session, *prompt)
		fmt.Println()
		return e
	}
	help()
	type answer struct {
		line string
		err  error
	}
	lines := make(chan answer, 1)
	want := make(chan struct{}, 1)
	// Read only one command at a time. Setup can safely read a secret when no
	// input request is active.
	go func() {
		for range want {
			s, e := in.read()
			lines <- answer{s, e}
			if e != nil {
				return
			}
		}
	}()
	type approval struct {
		description string
		reply       chan bool
		ctx         context.Context
	}
	approvals := make(chan approval)
	var pending *approval
	done := make(chan error, 1)
	shoves := make(chan string, 16)
	var cancel context.CancelFunc
	sig := make(chan os.Signal, 1)
	signal.Notify(sig, os.Interrupt)
	defer signal.Stop(sig)
	request := func() {
		// The line editor draws its own prompt when active; only print it
		// for the non-interactive fallback.
		if in.editor == nil {
			fmt.Print(cyan("rimeforge") + dim("> ") + bold(""))
		}
		want <- struct{}{}
	}

	// Tab completion helper (non-interactive fallback; the editor handles
	// suggestions and completion live when a console is present).
	showSuggestions := func(partial string) {
		if in.editor != nil {
			return
		}
		if !strings.HasPrefix(partial, "/") {
			return
		}
		matches := SuggestCommands(partial)
		if len(matches) == 0 {
			return
		}
		fmt.Println()
		fmt.Println(dim("  Suggestions:"))
		for _, m := range matches {
			fmt.Printf("    %s\n", cyan(m))
		}
		fmt.Println()
	}
	start := func(text, action string) {
		ctx, stop := context.WithCancel(context.Background())
		cancel = stop
		r := runner(shoves)
		ws.Approve = func(c context.Context, s string) bool {
			event := approval{s, make(chan bool, 1), c}
			select {
			case approvals <- event:
			case <-c.Done():
				return false
			}
			select {
			case approved := <-event.reply:
				return approved
			case <-c.Done():
				return false
			}
		}
		go func() {
			if action != "" {
				v, e := r.Prepare(ctx, action, text)
				if e == nil {
					fmt.Println("\n" + v)
				}
				done <- e
			} else {
				done <- r.Run(ctx, session, text)
			}
		}()
	}
	request()
	for {
		select {
		case sigEvent := <-sig:
			_ = sigEvent
			if cancel != nil {
				cancel()
				fmt.Println("\n" + yellow("⚠ Cancelling…"))
			} else {
				return nil
			}
		case a := <-approvals:
			pending = &a
			fmt.Printf("\n%s Approve %s? %s [y/N]: %s", yellow("⚠"), bold(a.description), dim(""), bold(""))
		case err := <-done:
			if cancel != nil {
				cancel()
			}
			cancel = nil
			pending = nil
			fmt.Println()
			if err != nil {
				fmt.Println(red("✗ Task stopped:") + " " + err.Error())
			} else {
				fmt.Println(green("✓ Ready."))
			}
			for len(shoves) > 0 {
				fmt.Println(yellow("⚠ Unapplied shove (resubmit):") + " " + <-shoves)
			}
			if in.editor == nil {
				fmt.Print(cyan("rimeforge") + dim("> "))
			}
		case item := <-lines:
			if item.err != nil {
				if cancel != nil {
					cancel()
					<-done
				}
				if errors.Is(item.err, io.EOF) {
					return nil
				}
				return item.err
			}
			line := strings.TrimSpace(item.line)
			// Show suggestions for partial commands
			if strings.HasPrefix(line, "/") && len(line) > 1 && !strings.Contains(line, " ") {
				showSuggestions(line)
			}
			if pending != nil {
				a := pending
				pending = nil
				a.reply <- strings.EqualFold(line, "y") || strings.EqualFold(line, "yes")
				request()
				continue
			}
			if cancel != nil {
				if line == "/cancel" || line == "/exit" {
					cancel()
					if line == "/exit" {
						<-done
						return nil
					}
				} else if strings.HasPrefix(line, "/shove ") {
					select {
					case shoves <- strings.TrimSpace(strings.TrimPrefix(line, "/shove ")):
						fmt.Println("Queued for next boundary.")
					default:
						fmt.Println("Shove queue full.")
					}
				} else if line != "" {
					fmt.Println("Task active: use /shove TEXT or /cancel.")
				}
				request()
				continue
			}
			command, arg, _ := strings.Cut(line, " ")
			arg = strings.TrimSpace(arg)
			switch command {
			case "", "/help":
				if line != "" {
					help()
				}
			case "/menu", "/m":
				mr := bufio.NewReader(os.Stdin)
				items := []MenuItem{
					{Label: "Switch mode", Desc: "Toggle between Plan and Act"},
					{Label: "Switch profile", Desc: "Change API profile / model"},
					{Label: "Session history", Desc: "Browse, favorite, and resume sessions"},
					{Label: "Checkpoints", Desc: "View and restore workspace snapshots"},
					{Label: "New session", Desc: "Start fresh"},
					{Label: "Token budget", Desc: "Adjust context and output limits"},
				}
				choice := ChooseMenu(mr, "Quick Actions", items)
				switch choice {
				case 0: // Switch mode
					mitems := []MenuItem{
						{Label: "Plan mode (read-only)", Desc: "Explore and analyze without changes", Active: ws.Plan},
						{Label: "Act mode (execute)", Desc: "Edits and commands require approval", Active: !ws.Plan},
					}
					sel := ChooseMenu(mr, "Select Mode", mitems)
					if sel == 0 {
						ws.Plan = true
						fmt.Println(green("✓ Switched to ") + yellow("[PLAN]") + dim(" read-only"))
					} else if sel == 1 {
						ws.Plan = false
						fmt.Println(green("✓ Switched to ") + green("[ACT]") + dim(" execution"))
					}
				case 1: // Switch profile
					ps, pe := store.Profiles()
					if pe != nil {
						fmt.Println(red("✗ ") + pe.Error())
						break
					}
					if len(ps) == 0 {
						fmt.Println(yellow("  No profiles configured."))
						break
					}
					pitems := make([]MenuItem, len(ps))
					for i, x := range ps {
						desc := x.BaseURL
						if x.Model != "" {
							desc += " · " + x.Model
						}
						pitems[i] = MenuItem{Label: x.Name, Desc: desc, Active: x.Name == p.Name}
					}
					pitems = append(pitems, MenuItem{Label: "+ Add new profile", Desc: "Configure a new API endpoint"})
					sel := ChooseMenu(mr, "Select Profile", pitems)
					if sel == len(ps) {
						next, ae := setup(in, store, "")
						if ae != nil {
							fmt.Println(red("✗ ") + ae.Error())
						} else if nc, ce := agent.NewClient(next); ce == nil {
							p, client = next, nc
							fmt.Println(green("✓ Profile ") + bold(next.Name) + dim(" active"))
						}
					} else if sel >= 0 && sel < len(ps) {
						nc, ce := agent.NewClient(ps[sel])
						if ce != nil {
							fmt.Println(red("✗ ") + ce.Error())
						} else {
							p, client = ps[sel], nc
							fmt.Println(green("✓ Switched to ") + bold(p.Name) + dim(" · " + p.Model))
						}
					}
				case 2: // Session history
					ss, se := store.Sessions(ws.Root)
					if se != nil {
						fmt.Println(red("✗ ") + se.Error())
						break
					}
					if len(ss) == 0 {
						fmt.Println(yellow("  No sessions in this workspace."))
						break
					}
					sitems := make([]MenuItem, len(ss))
					for i, s := range ss {
						task := s.TaskText
						if task == "" {
							task = s.Title
						}
						if len(task) > 50 {
							task = task[:47] + "..."
						}
						desc := s.Updated
						if s.TokensIn > 0 || s.TokensOut > 0 {
							desc += fmt.Sprintf(" · %d→%d tok", s.TokensIn, s.TokensOut)
						}
						sitems[i] = MenuItem{Label: task, Desc: desc, Active: s.IsFavorited}
					}
					sel := ChooseMenu(mr, "Sessions (● = favorited)", sitems)
					if sel >= 0 {
						session = ss[sel].ID
						fmt.Println(green("✓ Loaded session ") + bold(fmt.Sprintf("%d", session)) + dim(" · " + ss[sel].TaskText))
						fmt.Print(dim("  Toggle favorite? [y/N]: "))
						fline, _ := in.read()
						if strings.EqualFold(strings.TrimSpace(fline), "y") {
							store.ToggleFavorite(ss[sel].ID, !ss[sel].IsFavorited)
							if ss[sel].IsFavorited {
								fmt.Println(green("  ★ Added to favorites"))
							} else {
								fmt.Println(yellow("  Removed from favorites"))
							}
						}
					}
				case 3: // Checkpoints
					cm, ce := agent.NewCheckpointManager(ws, session)
					if ce != nil {
						fmt.Println(red("✗ ") + ce.Error())
						break
					}
					if !cm.IsEnabled() {
						fmt.Println(yellow("  Checkpoints not available."))
						break
					}
					cctx, cstop := context.WithTimeout(context.Background(), 10*time.Second)
					checkpoints, cpErr := cm.ListCheckpoints(cctx, 10)
					cstop()
					if cpErr != nil {
						fmt.Println(red("✗ ") + cpErr.Error())
						break
					}
					if len(checkpoints) == 0 {
						fmt.Println(yellow("  No checkpoints yet."))
						break
					}
					citems := make([]MenuItem, len(checkpoints))
					for i, cp := range checkpoints {
						citems[i] = MenuItem{Label: cp.Hash[:8], Desc: cp.Description}
					}
					csel := ChooseMenu(mr, "Restore Checkpoint", citems)
					if csel >= 0 {
						fmt.Print(bold("  Confirm restore? [y/N]: "))
						rline, _ := in.read()
						if strings.EqualFold(strings.TrimSpace(rline), "y") {
							rctx, rstop := context.WithTimeout(context.Background(), 30*time.Second)
							err := cm.Restore(rctx, checkpoints[csel].Hash)
							rstop()
							if err != nil {
								fmt.Println(red("✗ ") + err.Error())
							} else {
								fmt.Println(green("✓ Restored to ") + bold(checkpoints[csel].Hash[:8]))
							}
						}
					}
				case 4: // New session
					session, e = store.NewSession(ws.Root, "New task")
					if e != nil {
						fmt.Println(red("✗ ") + e.Error())
					} else {
						fmt.Println(green("✓ New session ") + bold(fmt.Sprintf("%d", session)))
					}
				case 5: // Token budget
					fmt.Println(dim("  Current context: ") + bold(fmt.Sprintf("%d", p.Context)))
					fmt.Println(dim("  Current output:  ") + bold(fmt.Sprintf("%d", p.MaxTokens)))
					fmt.Print("  New context size (enter to keep): ")
					cctxLine, _ := in.read()
					cctxLine = strings.TrimSpace(cctxLine)
					fmt.Print("  New max output tokens (enter to keep): ")
					mtokLine, _ := in.read()
					mtokLine = strings.TrimSpace(mtokLine)
					next := p
					if cctxLine != "" {
						n, ae := strconv.Atoi(cctxLine)
						if ae != nil || n < 2048 {
							fmt.Println(red("✗ Context must be >= 2048"))
						} else {
							next.Context = n
						}
					}
					if mtokLine != "" {
						n, ae := strconv.Atoi(mtokLine)
						if ae != nil || n < 1 {
							fmt.Println(red("✗ Max tokens must be >= 1"))
						} else {
							next.MaxTokens = n
						}
					}
					if next.Context < 2048 || next.MaxTokens >= next.Context-1000 {
						fmt.Println(yellow("  Leave at least 1000 tokens for input."))
					} else {
						p = next
						client.MaxTokens = p.MaxTokens
						if e = store.SaveProfile(p); e != nil {
							fmt.Println(red("✗ ") + e.Error())
						} else {
							fmt.Println(green("✓ Context ") + bold(fmt.Sprintf("%d", p.Context)) + dim(" · output ") + bold(fmt.Sprintf("%d", p.MaxTokens)))
						}
					}
				}
			case "/exit", "exit", "quit":
				return nil
			case "/workspace":
				if arg == "" {
					fmt.Println(ws.Root)
					break
				}
				next, err := agent.NewWorkspace(arg)
				if err != nil {
					fmt.Println(err)
					break
				}
				next.Plan = ws.Plan
				known, err := store.Sessions(next.Root)
				if err != nil {
					return err
				}
				if len(known) > 0 {
					session = known[0].ID
				} else {
					session, e = store.NewSession(next.Root, "New task")
					if e != nil {
						return e
					}
				}
				ws = next
				fmt.Println("Workspace:", ws.Root, "| Session:", session)
			case "/new":
				session, e = store.NewSession(ws.Root, "New task")
				if e != nil {
					return e
				}
				fmt.Println("Session", session)
			case "/history":
				ss, e := store.Sessions(ws.Root)
				if e != nil {
					return e
				}
				for _, s := range ss {
					fav := ""
					if s.IsFavorited {
						fav = "★ "
					}
					tokens := ""
					if s.TokensIn > 0 || s.TokensOut > 0 {
						tokens = fmt.Sprintf(" [%d→%d tok]", s.TokensIn, s.TokensOut)
					}
					task := s.TaskText
					if len(task) > 60 {
						task = task[:57] + "..."
					}
					if task == "" {
						task = s.Title
					}
					fmt.Printf("%s%d  %s  %s%s\n", fav, s.ID, s.Updated, task, tokens)
				}
			case "/favorites":
				favs, e := store.GetFavorites(ws.Root)
				if e != nil {
					return e
				}
				if len(favs) == 0 {
					fmt.Println("No favorited sessions")
					break
				}
				for _, s := range favs {
					task := s.TaskText
					if len(task) > 60 {
						task = task[:57] + "..."
					}
					if task == "" {
						task = s.Title
					}
					fmt.Printf("%d  %s  %s\n", s.ID, s.Updated, task)
				}
			case "/favorite":
				id, err := strconv.ParseInt(arg, 10, 64)
				if err != nil {
					fmt.Println("Usage: /favorite <session-id>")
					break
				}
				// Toggle favorite
				ss, e := store.Sessions(ws.Root)
				if e != nil {
					return e
				}
				found := false
				for _, s := range ss {
					if s.ID == id {
						store.ToggleFavorite(id, !s.IsFavorited)
						status := "added to"
						if s.IsFavorited {
							status = "removed from"
						}
						fmt.Printf("Session %d %s favorites\n", id, status)
						found = true
						break
					}
				}
				if !found {
					fmt.Println("Session not found")
				}
			case "/search":
				if arg == "" {
					fmt.Println("Usage: /search <query>")
					break
				}
				results, e := store.SearchSessions(ws.Root, arg, 20)
				if e != nil {
					return e
				}
				if len(results) == 0 {
					fmt.Println("No matching sessions")
					break
				}
				for _, s := range results {
					task := s.TaskText
					if len(task) > 60 {
						task = task[:57] + "..."
					}
					if task == "" {
						task = s.Title
					}
					fav := ""
					if s.IsFavorited {
						fav = "★ "
					}
					fmt.Printf("%s%d  %s  %s\n", fav, s.ID, s.Updated, task)
				}
			case "/resume":
				id, err := strconv.ParseInt(arg, 10, 64)
				ss, se := store.Sessions(ws.Root)
				if err != nil || se != nil {
					fmt.Println("Invalid session ID")
					break
				}
				matched := false
				for _, s := range ss {
					if id == s.ID {
						session = id
						matched = true
						break
					}
				}
				if matched {
					fmt.Println("Loaded session", session)
				} else {
					fmt.Println("Session not in current workspace")
				}
			case "/show":
				rows, e := store.Messages(session, 0)
				if e != nil {
					return e
				}
				for _, m := range rows {
					fmt.Printf("[%s] %s\n", m.Role, m.Content)
				}
			case "/continue":
				start("", "")
			case "/profiles":
				ps, e := store.Profiles()
				if e != nil {
					return e
				}
				for _, x := range ps {
					fmt.Printf("%s  %s  %s\n", x.Name, x.BaseURL, x.Model)
				}
			case "/profile":
				ps, e := store.Profiles()
				if e != nil {
					return e
				}
				next, ok := selectProfile(ps, arg)
				if !ok {
					fmt.Println("Unknown profile")
					break
				}
				nc, err := agent.NewClient(next)
				if err != nil {
					fmt.Println(err)
					break
				}
				p, client = next, nc
				fmt.Println("Selected", p.Name, p.Model)
			case "/add":
				next, err := setup(in, store, arg)
				if err != nil {
					fmt.Println(err)
					break
				}
				if nc, err := agent.NewClient(next); err == nil {
					p, client = next, nc
				}
			case "/models":
				ctx, stop := context.WithTimeout(context.Background(), 45*time.Second)
				ms, e := client.Models(ctx)
				stop()
				if e != nil {
					fmt.Println(e)
				} else {
					for _, m := range ms {
						fmt.Println(m)
					}
				}
			case "/model":
				if arg == "" {
					fmt.Println("Current:", p.Model)
					break
				}
				p.Model = arg
				client.Model = arg
				if e = store.SaveProfile(p); e != nil {
					return e
				}
			case "/context", "/max-tokens":
				n, err := strconv.Atoi(arg)
				if err != nil || n < 1 {
					fmt.Println("Enter a positive token count")
					break
				}
				next := p
				if command == "/context" {
					next.Context = n
				} else {
					next.MaxTokens = n
				}
				if next.Context < 2048 || next.MaxTokens >= next.Context-1000 {
					fmt.Println("Leave at least 1000 tokens for input.")
					break
				}
				p = next
				client.MaxTokens = p.MaxTokens
				if e = store.SaveProfile(p); e != nil {
					return e
				}
				fmt.Printf("Context %d; output %d tokens\n", p.Context, p.MaxTokens)
			case "/plan":
				ws.Plan = true
				fmt.Println("Plan: read-only")
			case "/act":
				ws.Plan = false
				fmt.Println("Act: edits/commands require approval")
			case "/reason":
				if arg == "" {
					pages, e := store.ReasonPages(session)
					if e != nil {
						return e
					}
					for _, page := range pages {
						fmt.Printf("page %d | turn %d | %d compressed bytes\n", page.ID, page.Turn, page.CompressedBytes)
					}
				} else {
					id, e := strconv.ParseInt(arg, 10, 64)
					if e != nil {
						fmt.Println("Invalid page")
						break
					}
					text, e := store.Reason(session, id)
					if e != nil {
						fmt.Println(e)
					} else {
						fmt.Println(text)
					}
				}
			case "/clarify", "/ac":
				if arg == "" {
					fmt.Println("Supply a draft after the command")
				} else {
					start(arg, strings.TrimPrefix(command, "/"))
				}
			case "/checkpoints":
				cm, err := agent.NewCheckpointManager(ws, session)
				if err != nil {
					fmt.Println(err)
					break
				}
				if !cm.IsEnabled() {
					fmt.Println("Checkpoint system not available (not a git repo or git not installed)")
					break
				}
				ctx, stop := context.WithTimeout(context.Background(), 10*time.Second)
				checkpoints, err := cm.ListCheckpoints(ctx, 10)
				stop()
				if err != nil {
					fmt.Println(err)
					break
				}
				if len(checkpoints) == 0 {
					fmt.Println("No checkpoints yet")
					break
				}
				fmt.Println("Recent checkpoints:")
				for _, cp := range checkpoints {
					fmt.Printf("  %s  %s\n", cp.Hash[:8], cp.Description)
				}
			case "/restore":
				if arg == "" {
					fmt.Println("Usage: /restore <commit-hash>")
					break
				}
				cm, err := agent.NewCheckpointManager(ws, session)
				if err != nil {
					fmt.Println(err)
					break
				}
				if !cm.IsEnabled() {
					fmt.Println("Checkpoint system not available")
					break
				}
				ctx, stop := context.WithTimeout(context.Background(), 30*time.Second)
				err = cm.Restore(ctx, arg)
				stop()
				if err != nil {
					fmt.Println(err)
				} else {
					fmt.Println("Workspace restored to", arg[:8])
				}
			case "/usage":
				u, e := store.AggregateUsage(session)
				if e != nil {
					fmt.Println(e)
					break
				}
				if u.Requests == 0 {
					fmt.Println("No usage recorded yet")
					break
				}
				fmt.Printf("Requests: %d\n", u.Requests)
				fmt.Printf("Input tokens:  %d\n", u.PromptTokens)
				fmt.Printf("Output tokens: %d\n", u.CompletionTokens)
				fmt.Printf("Total tokens:  %d\n", u.TotalTokens)
				if u.CacheReadTokens > 0 || u.CacheWriteTokens > 0 {
					fmt.Printf("Cache reads:   %d\n", u.CacheReadTokens)
					fmt.Printf("Cache writes:  %d\n", u.CacheWriteTokens)
				}
			case "/events":
				limit := 20
				if arg != "" {
					if n, e := strconv.Atoi(arg); e == nil && n > 0 {
						limit = min(n, 100)
					}
				}
				events, e := store.Events(session, limit)
				if e != nil {
					fmt.Println(e)
					break
				}
				if len(events) == 0 {
					fmt.Println("No events recorded")
					break
				}
				for _, ev := range events {
					fmt.Printf("[%s] %s\n", ev.Created, ev.Kind)
				}
			case "/diff":
				if arg == "" {
					fmt.Println("Usage: /diff <commit-hash>")
					break
				}
				cm, err := agent.NewCheckpointManager(ws, session)
				if err != nil {
					fmt.Println(err)
					break
				}
				if !cm.IsEnabled() {
					fmt.Println("Checkpoint system not available")
					break
				}
				ctx, stop := context.WithTimeout(context.Background(), 15*time.Second)
				diff, err := cm.Diff(ctx, arg)
				stop()
				if err != nil {
					fmt.Println(err)
					break
				}
				if diff == "" {
					fmt.Println("No changes since checkpoint", arg[:8])
				} else {
					fmt.Println(diff)
				}
			case "/cancel", "/shove":
				fmt.Println("No active task")
			default:
				if strings.HasPrefix(command, "/") {
					fmt.Println("Unknown command; /help")
				} else {
					start(line, "")
				}
			}
			request()
		}
	}
}
