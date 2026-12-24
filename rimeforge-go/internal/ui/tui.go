// Package ui implements the bubbletea TUI for RimeForge Go.
package ui

import (
	"context"
	"fmt"

	tea "github.com/charmbracelet/bubbletea"
	"github.com/charmbracelet/lipgloss"

	"rimeforge-go/internal/agent"
)

// Options is what the TUI shows in the status line and passes to ChatFn.
type Options struct {
	ProviderID string
	Model      string
	KeySource  string
	WorkDir    string
	System     string
}

// ChatFn runs one user turn (the agent loop) and streams progress events.
type ChatFn func(ctx context.Context, opts *Options, prompt string, onEvent func(agent.Event)) error

// Run launches the interactive TUI. It blocks until the user quits.
func Run(ctx context.Context, opts *Options, chat ChatFn) error {
	cfg := tea.WithAltScreen()
	m := newModel(opts, chat)
	prog := tea.NewProgram(&m, cfg)
	m.prog = prog
	_, err := prog.Run()
	if err != nil {
		if ctx.Err() != nil {
			return nil
		}
		return fmt.Errorf("tui: %w", err)
	}
	return nil
}

var (
	titleStyle = lipgloss.NewStyle().
			Bold(true).Foreground(lipgloss.Color("212"))
	providerStyle = lipgloss.NewStyle().
			Foreground(lipgloss.Color("245")).Italic(true)
	userPromptStyle = lipgloss.NewStyle().
			Foreground(lipgloss.Color("98")).Bold(true)
	userTextWrapStyle = lipgloss.NewStyle().
			Foreground(lipgloss.Color("255"))
	assistantStyle = lipgloss.NewStyle().
			Foreground(lipgloss.Color("255"))
	toolStyle = lipgloss.NewStyle().
			Foreground(lipgloss.Color("214"))
	toolOutputStyle = lipgloss.NewStyle().
			Foreground(lipgloss.Color("245")).MarginLeft(2)
	errorStyle = lipgloss.NewStyle().
			Foreground(lipgloss.Color("196"))
	dimStyle = lipgloss.NewStyle().
			Foreground(lipgloss.Color("240"))
	borderColor   = lipgloss.Color("238")
	readyCursor   = lipgloss.AdaptiveColor{Light: "236", Dark: "212"}
	borderStyle   = lipgloss.NewStyle().Border(lipgloss.NormalBorder()).BorderForeground(borderColor)
	inputStyle    = lipgloss.NewStyle().Border(lipgloss.NormalBorder()).BorderForeground(borderColor).Padding(0, 1)
)

// truncateTail keeps the last max runes of s for display.
func truncateTail(s string, max int) string {
	if len(s) <= max {
		return s
	}
	return "…" + s[len(s)-max:]
}
