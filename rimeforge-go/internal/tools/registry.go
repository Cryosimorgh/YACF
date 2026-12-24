// Package tools implements the agent's tool registry and built-in tools.
package tools

import (
	"context"
	"encoding/json"
	"fmt"
	"sort"

	"rimeforge-go/internal/llm"
)

// Tool is a callable tool with a JSON-Schema parameter spec.
type Tool struct {
	Def    llm.ToolDef
	Invoke func(ctx context.Context, args json.RawMessage) (string, error)
}

// Registry holds the available tools.
type Registry struct {
	tools map[string]Tool
	order []string
}

// NewRegistry returns an empty registry.
func NewRegistry() *Registry {
	return &Registry{tools: map[string]Tool{}}
}

// Add registers a tool.
func (r *Registry) Add(t Tool) {
	if _, ok := r.tools[t.Def.Name]; !ok {
		r.order = append(r.order, t.Def.Name)
	}
	r.tools[t.Def.Name] = t
}

// Get returns a tool by name.
func (r *Registry) Get(name string) (Tool, bool) {
	t, ok := r.tools[name]
	return t, ok
}

// Exec runs a tool call, returning its output (errors become strings).
func (r *Registry) Exec(ctx context.Context, call llm.ToolCall) (string, error) {
	t, ok := r.tools[call.Name]
	if !ok {
		return fmt.Sprintf("unknown tool %q", call.Name), nil
	}
	out, err := t.Invoke(ctx, call.Args)
	if err != nil {
		return out, err
	}
	return out, nil
}

// Definitions returns the tool definitions for the model, in stable order.
func (r *Registry) Definitions() []llm.ToolDef {
	out := make([]llm.ToolDef, 0, len(r.order))
	for _, n := range r.order {
		out = append(out, r.tools[n].Def)
	}
	return out
}

// Names lists registered tool names (sorted).
func (r *Registry) Names() []string {
	names := make([]string, len(r.order))
	copy(names, r.order)
	sort.Strings(names)
	return names
}

// Filter returns a new registry containing only the named tools (order kept).
// Names missing from the registry are ignored. An empty/nil list returns a
// copy of the full registry.
func (r *Registry) Filter(names []string) *Registry {
	out := NewRegistry()
	if len(names) == 0 {
		for _, n := range r.order {
			out.Add(r.tools[n])
		}
		return out
	}
	want := map[string]bool{}
	for _, n := range names {
		want[n] = true
	}
	for _, n := range r.order {
		if want[n] {
			out.Add(r.tools[n])
		}
	}
	return out
}

// DecodeArgs unmarshals tool arguments into a struct, tolerating empty args.
func DecodeArgs(raw json.RawMessage, dst any) error {
	if len(raw) == 0 || string(raw) == "null" {
		return nil
	}
	return json.Unmarshal(raw, dst)
}
