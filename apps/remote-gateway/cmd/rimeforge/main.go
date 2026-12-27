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
	"strconv"
	"strings"
	"time"

	"golang.org/x/term"
	"rimeforge-remote/internal/agent"
)

var version = "0.1.0-dev"

//go:embed THIRD_PARTY_NOTICES.txt
var notices string

type input struct{ r *bufio.Reader }

func (i input) read() (string, error) {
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
	if term.IsTerminal(int(os.Stdin.Fd())) {
		b, e := term.ReadPassword(int(os.Stdin.Fd()))
		fmt.Println()
		return string(b), e
	}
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
func help() {
	fmt.Println(`Commands:
  /workspace PATH  Open a different project directory
  /new             New session
  /history         List workspace sessions
  /resume ID       Load a session; /continue resumes the last turn
  /show            Show persisted conversation
  /profiles        List profiles; /profile NAME switches profile
  /add             Add or update a direct/relay profile
  /models          Discover models; /model ID selects one
  /context N       Set model context size
  /max-tokens N    Set maximum output tokens
  /plan, /act      Read-only planning / approved edits and commands
  /shove TEXT      Steer at the next model boundary (while running)
  /cancel          Cancel current generation
  /reason          List compressed reasoning pages; /reason ID opens one
  /clarify TEXT    Rewrite a draft, without executing it
  /ac TEXT         Generate concise acceptance criteria
  /help            Commands
  /exit            Quit`)
}
func main() {
	if e := run(); e != nil {
		fmt.Fprintln(os.Stderr, "RimeForge:", e)
		os.Exit(1)
	}
}
func run() error {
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
	in := input{bufio.NewReader(os.Stdin)}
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
	fmt.Printf("RimeForge Go %s | %s | %s\nWorkspace: %s\n", version, p.Name, p.Model, ws.Root)
	fmt.Println("Session:", session)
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
	request := func() { fmt.Print("rimeforge> "); want <- struct{}{} }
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
				fmt.Println("\nCancelling…")
			} else {
				return nil
			}
		case a := <-approvals:
			pending = &a
			fmt.Printf("\nApprove %s? [y/N]: ", a.description)
		case err := <-done:
			if cancel != nil {
				cancel()
			}
			cancel = nil
			pending = nil
			fmt.Println()
			if err != nil {
				fmt.Println("Task stopped:", err)
			} else {
				fmt.Println("Ready.")
			}
			for len(shoves) > 0 {
				fmt.Println("Unapplied shove (resubmit):", <-shoves)
			}
			fmt.Print("rimeforge> ")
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
					fmt.Printf("%d  %s  %s\n", s.ID, s.Updated, s.Title)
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
