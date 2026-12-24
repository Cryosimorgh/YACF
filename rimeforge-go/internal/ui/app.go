package ui

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/charmbracelet/bubbles/key"
	"github.com/charmbracelet/bubbles/textarea"
	tea "github.com/charmbracelet/bubbletea"
	"github.com/charmbracelet/lipgloss"

	"rimeforge-go/internal/agent"
	"rimeforge-go/internal/llm"
)

type viewMsgKind int

const (
	msgUser viewMsgKind = iota
	msgAssistant
	msgTool
	msgError
	msgInfo
)

type viewMsg struct {
	kind viewMsgKind
	text string
	tool *agent.ToolInfo
}

// TUI message types.
type msgDelta string
type msgToolStart struct{ info *agent.ToolInfo }
type msgToolDone struct{ info *agent.ToolInfo }
type msgTurnDone struct{ usage llm.Usage }
type msgTurnErr struct{ err error }

type Model struct {
	opts     *Options
	chat     ChatFn
	prog     *tea.Program
	ta       textarea.Model
	messages []viewMsg
	live     string
	busy     bool
	cancel   context.CancelFunc
	enter    key.Binding
	usage    llm.Usage
	width    int
	height   int
	quit     bool
}

func newModel(opts *Options, chat ChatFn) Model {
	ta := textarea.New()
	ta.Prompt = "› "
	ta.ShowLineNumbers = false
	ta.Focus()
	ta.CharLimit = 100000
	// Enter/ctrl+m submit (intercepted in Update); ctrl+j inserts a newline.
	ta.KeyMap.InsertNewline = key.NewBinding(key.WithKeys("enter", "ctrl+m", "ctrl+j"))
	enter := key.NewBinding(key.WithKeys("enter", "ctrl+m"))
	return Model{opts: opts, chat: chat, ta: ta, enter: enter}
}

// Init implements tea.Model.
func (m *Model) Init() tea.Cmd {
	return nil
}

// Update implements tea.Model.
func (m *Model) Update(msg tea.Msg) (tea.Model, tea.Cmd) {
	switch msg := msg.(type) {
	case tea.WindowSizeMsg:
		m.width = msg.Width
		m.height = msg.Height
		return m, nil
	case msgDelta:
		if m.busy {
			m.live += string(msg)
		}
		return m, nil
	case msgToolStart:
		m.messages = append(m.messages, viewMsg{kind: msgTool, tool: msg.info})
		return m, nil
	case msgTurnDone:
		if m.live != "" {
			m.messages = append(m.messages, viewMsg{kind: msgAssistant, text: strings.TrimSpace(m.live)})
			m.live = ""
		}
		m.usage = msg.usage
		m.busy = false
		m.cancel = nil
		return m, nil
	case msgTurnErr:
		m.busy = false
		m.cancel = nil
		if m.live != "" {
			m.messages = append(m.messages, viewMsg{kind: msgAssistant, text: strings.TrimSpace(m.live)})
			m.live = ""
		}
		m.messages = append(m.messages, viewMsg{kind: msgError, text: msg.err.Error()})
		return m, nil
	case tea.KeyMsg:
		if key.Matches(msg, m.enter) {
			if !m.busy {
				return m, m.submit()
			}
			return m, nil
		}
		if m.busy {
			if msg.String() == "esc" && m.cancel != nil {
				m.cancel()
			}
			return m, nil
		}
		if msg.String() == "ctrl+c" {
			m.quit = true
			return m, tea.Quit
		}
		var cmd tea.Cmd
		m.ta, cmd = m.ta.Update(msg)
		return m, cmd
	}
	return m, nil
}

// submit starts a turn from the input buffer.
func (m *Model) submit() tea.Cmd {
	input := strings.TrimSpace(m.ta.Value())
	if input == "" {
		return nil
	}
	m.ta.Reset()
	if strings.HasPrefix(input, "/") {
		return m.handleCommand(input)
	}
	m.messages = append(m.messages, viewMsg{kind: msgUser, text: input})
	m.live = ""
	ctx, cancel := context.WithCancel(context.Background())
	m.cancel = cancel
	m.busy = true
	opts := *m.opts
	chat := m.chat
	prog := m.prog
	go func() {
		onEvent := func(ev agent.Event) {
			switch ev.Kind {
			case agent.TextDelta:
				prog.Send(msgDelta(ev.Text))
			case agent.ToolStart:
				prog.Send(msgToolStart{info: ev.Tool})
			case agent.ToolDone:
				prog.Send(msgToolDone{info: ev.Tool})
			case agent.Error:
				prog.Send(msgTurnErr{err: ev.Err})
			case agent.Done:
				prog.Send(msgTurnDone{usage: ev.Usage})
			}
		}
		if err := chat(ctx, &opts, input, onEvent); err != nil {
			if ctx.Err() == nil {
				prog.Send(msgTurnErr{err: err})
			}
		} else {
			prog.Send(msgTurnDone{})
		}
	}()
	return nil
}

// handleCommand processes slash commands.
func (m *Model) handleCommand(cmd string) tea.Cmd {
	parts := strings.SplitN(cmd, " ", 2)
	name := strings.ToLower(parts[0])
	arg := ""
	if len(parts) > 1 {
		arg = strings.TrimSpace(parts[1])
	}
	switch name {
	case "/quit", "/q":
		m.quit = true
		return tea.Quit
	case "/help":
		m.messages = append(m.messages, viewMsg{kind: msgInfo, text: strings.Join([]string{
			"commands: /help /quit /clear /model <name> /tokens /provider /key",
			"keys: Enter send · Esc cancel turn · Ctrl+J newline · Ctrl+C quit",
		}, "\n")})
	case "/clear":
		m.messages = nil
		m.live = ""
	case "/model":
		if arg == "" {
			m.messages = append(m.messages, viewMsg{kind: msgInfo, text: "current model: " + m.opts.Model})
			break
		}
		m.opts.Model = arg
		m.messages = append(m.messages, viewMsg{kind: msgInfo, text: "model set to " + arg})
	case "/provider":
		m.messages = append(m.messages, viewMsg{kind: msgInfo, text: "provider: " + m.opts.ProviderID + " (switch via config file)"})
	case "/key":
		src := m.opts.KeySource
		if src == "" {
			src = "none"
		}
		m.messages = append(m.messages, viewMsg{kind: msgInfo, text: "API key source: " + src})
	case "/tokens":
		m.messages = append(m.messages, viewMsg{kind: msgInfo, text: fmt.Sprintf("last turn: %d in / %d out tokens", m.usage.InputTokens, m.usage.OutputTokens)})
	default:
		m.messages = append(m.messages, viewMsg{kind: msgInfo, text: "unknown command; /help for a list"})
	}
	return nil
}

// View implements tea.Model.
func (m *Model) View() string {
	w, h := m.width, m.height
	if w <= 0 {
		w, h = 80, 24
	}
	if h <= 0 {
		h = 24
	}

	header := titleStyle.Render("RimeForge") + " " +
		providerStyle.Render(m.opts.ProviderID+" · "+m.opts.Model)
	if m.usage.InputTokens > 0 || m.usage.OutputTokens > 0 {
		header += " " + dimStyle.Render(fmt.Sprintf("(%dk in / %dk out)",
			m.usage.InputTokens/1024, m.usage.OutputTokens/1024))
	}
	status := "ready"
	if m.busy {
		status = dimStyle.Render("working… (esc to cancel)")
	} else if m.quit {
		status = dimStyle.Render("bye")
	}
	topLine := lipgloss.JoinHorizontal(lipgloss.Top, header, status)

	body := []string{}
	for _, msg := range m.messages {
		switch msg.kind {
		case msgUser:
			body = append(body, userPromptStyle.Render("you ›")+"\n"+
				lipgloss.NewStyle().Width(w-4).Render(msg.text))
		case msgAssistant:
			body = append(body, lipgloss.NewStyle().Width(w-4).Render(msg.text))
		case msgTool:
			t := msg.tool
			if t == nil {
				continue
			}
			line := toolStyle.Render(fmt.Sprintf("⚙ %s(%s)…", t.Name, truncateTail(t.Args, 60)))
			if t.Duration > 0 {
				dur := t.Duration.Round(10 * time.Millisecond).String()
				if t.IsError {
					line = errorStyle.Render(fmt.Sprintf("✗ %s failed after %s", t.Name, dur))
				} else {
					line = toolStyle.Render(fmt.Sprintf("✓ %s %s", t.Name, dur))
				}
				if out := truncateTail(strings.TrimSpace(t.Output), 500); out != "" {
					line += "\n" + toolOutputStyle.Render(lipgloss.NewStyle().Width(w-8).Render(out))
				}
			}
			body = append(body, line)
		case msgError:
			body = append(body, errorStyle.Render("error: "+msg.text))
		case msgInfo:
			body = append(body, dimStyle.Render(msg.text))
		}
	}
	if m.busy {
		if m.live != "" {
			body = append(body, lipgloss.NewStyle().Width(w-4).Render(m.live)+" ▌")
		} else {
			body = append(body, dimStyle.Render("thinking…"))
		}
	}

	maxBody := h - 4
	if maxBody < 1 {
		maxBody = 1
	}
	lines := strings.Split(strings.Join(body, "\n"), "\n")
	if len(lines) > maxBody {
		lines = lines[len(lines)-maxBody:]
	}
	for len(lines) > 0 && lines[len(lines)-1] == "" {
		lines = lines[:len(lines)-1]
	}

	inputBlock := inputStyle.Render(m.ta.View())
	footer := dimStyle.Render("in " + m.opts.WorkDir + " · /help · ctrl+c")
	return strings.Join([]string{
		topLine,
		strings.Join(lines, "\n"),
		inputBlock,
		footer,
	}, "\n\n")
}

