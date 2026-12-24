// Package agent implements the tool-using chat loop that turns a user
// prompt into streamed text plus tool executions, feeding results back
// until the model produces a final answer.
package agent

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"rimeforge-go/internal/llm"
	"rimeforge-go/internal/tools"
)

// EventKind classifies progress events emitted while a turn runs.
type EventKind int

const (
	TextDelta EventKind = iota
	ToolStart
	ToolDone
	Error
	Done
	Clarify // the agent asked a clarifying question and is waiting for the user
)

// ToolInfo describes one tool execution for the UI.
type ToolInfo struct {
	Name     string
	Args     string
	Output   string
	IsError  bool
	Duration time.Duration
	// FilesChanged lists files this tool call read/created/modified (file
	// tracking). Populated by file-touching tools; empty otherwise.
	FilesChanged []string
}

// Event is a single progress notification for the UI.
type Event struct {
	Kind  EventKind
	Text  string
	Tool  *ToolInfo
	Usage llm.Usage
	Err   error
	// ClarifyID, when Kind == Clarify, identifies the pending question.
	ClarifyID string
	// Question, when Kind == Clarify, carries the question text + options.
	Question json.RawMessage
}

// RunRequest is one user turn.
type RunRequest struct {
	Model         string
	System        string
	History       []llm.Message
	Prompt        string
	MaxTokens     int
	Temperature   *float64
	MaxToolRounds int // default 25 when 0
	Provider      llm.Provider
	Tools         *tools.Registry
	ToolsDef      []llm.ToolDef // override; nil = full registry
	// HistoryOut, when non-nil, receives every message this turn appends
	// (the user prompt, then each assistant round and tool-result message)
	// so callers can persist the full conversation for the next turn.
	HistoryOut *[]llm.Message
	// Steer, when non-nil, receives mid-turn steering messages: after each
	// tool round any queued messages are drained and appended (with the
	// user prompt) so the model folds them into the next model call.
	Steer chan string
}

// Run executes the turn, streaming progress through onEvent. It returns
// the final assistant text, or an error.
func Run(ctx context.Context, req RunRequest, onEvent func(Event)) (string, error) {
	if req.MaxToolRounds <= 0 {
		req.MaxToolRounds = 25
	}
	messages := make([]llm.Message, 0, len(req.History)+1)
	messages = append(messages, req.History...)
	userMsg := llm.Message{Role: llm.RoleUser, Text: req.Prompt}
	messages = append(messages, userMsg)
	if req.HistoryOut != nil {
		*req.HistoryOut = append(*req.HistoryOut, userMsg)
	}

	toolDefs := req.ToolsDef
	if toolDefs == nil && req.Tools != nil {
		toolDefs = req.Tools.Definitions()
	}

	var finalText string
	for round := 0; ; round++ {
		if round >= req.MaxToolRounds {
			return finalText, errors.New("tool loop limit reached without a final answer")
		}

		sr := llm.StreamRequest{
			Model:       req.Model,
			MaxTokens:   req.MaxTokens,
			Temperature: req.Temperature,
			System:      req.System,
			Messages:    messages,
			Tools:       toolDefs,
		}

		assistantText, calls, usage, err := streamOneRound(ctx, req.Provider, sr, onEvent)
		if err != nil {
			onEvent(Event{Kind: Error, Err: err})
			return assistantText, err
		}
		finalText = assistantText
		if len(calls) == 0 {
			onEvent(Event{Kind: Done, Usage: usage})
			return finalText, nil
		}

		// Execute tool calls and feed results back.
		var results []llm.ToolResult
		for _, call := range calls {
			args := string(call.Args)
			if args == "" {
				args = "{}"
			}
			info := ToolInfo{Name: call.Name, Args: args}
			onEvent(Event{Kind: ToolStart, Tool: &info})
			if call.Name == "clarify" {
				// Surface the question to the UI before the tool blocks.
				onEvent(Event{Kind: Clarify, ClarifyID: call.ID, Question: call.Args})
			}

			start := time.Now()
			var out string
			var execErr error
			if req.Tools != nil {
				out, execErr = req.Tools.Exec(ctx, call)
			} else {
				out = "no tools registered"
			}
			info.Output = out
			info.IsError = execErr != nil
			info.Duration = time.Since(start)
			if fc := tools.FilesTouched(call.Name, call.Args); len(fc) > 0 {
				info.FilesChanged = fc
			}
			onEvent(Event{Kind: ToolDone, Tool: &info})

			tr := llm.ToolResult{ToolCallID: call.ID, Name: call.Name, Output: out, IsError: execErr != nil}
			if execErr != nil {
				tr.Output += "\n(error: " + execErr.Error() + ")"
			}
			results = append(results, tr)
		}
		assistantMsg := llm.Message{Role: llm.RoleAssistant, Text: assistantText, ToolCalls: calls}
		userResultsMsg := llm.Message{Role: llm.RoleUser, ToolResults: results}
		messages = append(messages, assistantMsg, userResultsMsg)
		if req.HistoryOut != nil {
			*req.HistoryOut = append(*req.HistoryOut, assistantMsg, userResultsMsg)
		}

		// Drain steering messages queued while tools ran and fold them into
		// the next model round as plain user input.
		if req.Steer != nil {
			var steer []string
			for {
				select {
				case m := <-req.Steer:
					steer = append(steer, m)
				default:
					goto drained
				}
			}
		drained:
			for _, m := range steer {
				sm := llm.Message{Role: llm.RoleUser, Text: m}
				messages = append(messages, sm)
				if req.HistoryOut != nil {
					*req.HistoryOut = append(*req.HistoryOut, sm)
				}
			}
		}
	}
}

// streamOneRound runs a single provider completion, forwarding text deltas
// and returning the accumulated text, tool calls, and usage.
func streamOneRound(
	ctx context.Context,
	provider llm.Provider,
	req llm.StreamRequest,
	onEvent func(Event),
) (string, []llm.ToolCall, llm.Usage, error) {
	if provider == nil {
		return "", nil, llm.Usage{}, errors.New("no provider configured")
	}
	events := make(chan llm.StreamEvent, 16)
	provider.Stream(ctx, req, events)

	var text string
	var calls []llm.ToolCall
	var usage llm.Usage
	for ev := range events {
		switch ev.Kind {
		case llm.EventTextDelta:
			text += ev.Text
			onEvent(Event{Kind: TextDelta, Text: ev.Text})
		case llm.EventUsage:
			usage = ev.Usage
		case llm.EventDone:
			text = ev.Text
			calls = ev.ToolCalls
			usage = ev.Usage
		case llm.EventError:
			return text, calls, usage, ev.Err
		}
	}
	return text, calls, usage, nil
}
