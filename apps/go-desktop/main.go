package main

import (
	"bufio"
	"context"
	"flag"
	"fmt"
	"os"
	"os/signal"
	"strconv"
	"strings"
)

func main() {
	if len(os.Args) == 1 && desktop() {
		return
	}
	if e := cli(); e != nil {
		fmt.Fprintln(os.Stderr, e)
		os.Exit(1)
	}
}
func cli() error {
	endpoint := flag.String("endpoint", "https://api.openai.com/v1/chat/completions", "full chat completions URL")
	model := flag.String("model", os.Getenv("RIMEFORGE_MODEL"), "model ID")
	root := flag.String("workspace", "", "workspace directory")
	act := flag.Bool("act", false, "enable approval-gated writes")
	session := flag.String("session", "", "resume session ID")
	list := flag.Bool("sessions", false, "list sessions")
	index := flag.Bool("graphize", false, "build workspace index")
	remember := flag.String("remember", "", "save a standing instruction")
	memList := flag.Bool("memory", false, "list memories")
	forget := flag.String("forget", "", "delete memory index")
	useMemory := flag.Bool("use-memory", false, "include saved memory in provider requests")
	budget := flag.Int("budget", 96000, "input byte budget")
	flag.Parse()
	s, e := newStore()
	if e != nil {
		return e
	}
	if *list {
		v, e := s.sessions()
		for _, x := range v {
			fmt.Println(x.ID, x.Title)
		}
		return e
	}
	if *remember != "" {
		return s.remember("instruction", *remember)
	}
	if *memList {
		m, e := s.memory()
		for i, v := range m {
			fmt.Printf("%d %s: %s\n", i, v.Category, v.Text)
		}
		return e
	}
	if *forget != "" {
		i, e := strconv.Atoi(*forget)
		if e != nil {
			return e
		}
		return s.forget(i)
	}
	w, e := openWorkspace(*root)
	if e != nil {
		return e
	}
	if *index {
		if w == nil {
			return fmt.Errorf("workspace required")
		}
		g, e := w.index()
		if e != nil {
			return e
		}
		fmt.Printf("Indexed %d files, %d symbols; skipped %d; truncated %v\n", g.Files, len(g.Symbols), g.Skipped, g.Truncated)
		return s.saveGraph(w, g)
	}
	prompt := strings.TrimSpace(strings.Join(flag.Args(), " "))
	if prompt == "" {
		flag.Usage()
		return nil
	}
	cfg := Config{*endpoint, *model, os.Getenv("RIMEFORGE_API_KEY")}
	if e = cfg.validate(); e != nil {
		return e
	}
	v := Session{ID: id(), Title: prompt}
	if *session != "" {
		v, e = s.load(*session)
		if e != nil {
			return e
		}
		if w == nil && v.Workspace != "" {
			w, e = openWorkspace(v.Workspace)
			if e != nil {
				return e
			}
		}
	}
	if w != nil {
		if *session != "" && w.Root != v.Workspace {
			return fmt.Errorf("workspace differs from session")
		}
		v.Workspace = w.Root
		if e = s.loadGraph(w); e != nil {
			return e
		}
	}
	var memory []Memory
	if *useMemory {
		memory, e = s.memory()
		if e != nil {
			return e
		}
	}
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt)
	defer cancel()
	input := bufio.NewReader(os.Stdin)
	var saveErr error
	fmt.Fprintln(os.Stderr, "Session:", v.ID)
	e = run(ctx, cfg, v.History, prompt, Options{w, *act, memory, *budget}, func(ev Event) {
		if ev.Text != "" {
			fmt.Print(ev.Text)
		}
		if ev.Status != "" {
			fmt.Fprintln(os.Stderr, "\n", ev.Status)
		}
		if ev.History != nil {
			v.History = ev.History
			if err := s.save(&v); err != nil {
				saveErr = err
				cancel()
			}
		}
		if ev.Approval != nil {
			fmt.Fprintln(os.Stderr, "\n", ev.Approval.Description, "\nApprove? Type yes:")
			answer := make(chan string, 1)
			go func() { line, _ := input.ReadString('\n'); answer <- line }()
			select {
			case <-ctx.Done():
				ev.Approval.Reply <- false
			case line := <-answer:
				ev.Approval.Reply <- strings.TrimSpace(line) == "yes"
			}
		}
	})
	fmt.Println()
	if saveErr != nil {
		return saveErr
	}
	return e
}
