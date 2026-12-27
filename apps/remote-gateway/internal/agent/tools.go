package agent

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

type Workspace struct {
	Root    string
	Plan    bool
	Approve func(context.Context, string) bool
}

func NewWorkspace(root string) (*Workspace, error) {
	r, e := filepath.Abs(root)
	if e != nil {
		return nil, e
	}
	r, e = filepath.EvalSymlinks(r)
	if e != nil {
		return nil, e
	}
	st, e := os.Stat(r)
	if e != nil || !st.IsDir() {
		return nil, errors.New("workspace must be an existing directory")
	}
	return &Workspace{Root: r}, nil
}
func inside(root, p string) bool {
	rel, e := filepath.Rel(root, p)
	return e == nil && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator)) && !filepath.IsAbs(rel)
}
func sensitive(p string) bool {
	for _, part := range strings.Split(filepath.ToSlash(p), "/") {
		part = strings.ToLower(part)
		if part == ".git" || part == ".env" || strings.HasPrefix(part, ".env.") || strings.HasSuffix(part, ".pem") || strings.HasSuffix(part, ".key") || part == "credentials.json" {
			return true
		}
	}
	return false
}
func (w *Workspace) resolve(name string, create bool) (string, error) {
	if name == "" {
		name = "."
	}
	if filepath.IsAbs(name) {
		return "", errors.New("use a workspace-relative path")
	}
	p := filepath.Join(w.Root, name)
	if !inside(w.Root, p) || sensitive(name) {
		return "", errors.New("path outside allowed workspace or sensitive path")
	}
	resolved, e := filepath.EvalSymlinks(p)
	if e != nil && create && errors.Is(e, os.ErrNotExist) {
		parent, err := filepath.EvalSymlinks(filepath.Dir(p))
		if err != nil {
			return "", err
		}
		resolved = filepath.Join(parent, filepath.Base(p))
		if st, err := os.Lstat(p); err == nil && st.Mode()&os.ModeSymlink != 0 {
			return "", errors.New("refusing dangling symlink")
		}
		e = nil
	}
	if e != nil {
		return "", e
	}
	rel, _ := filepath.Rel(w.Root, resolved)
	if !inside(w.Root, resolved) || sensitive(rel) {
		return "", errors.New("path resolves outside allowed workspace")
	}
	return resolved, nil
}
func tool(name, description string, props map[string]any, required ...string) Tool {
	return Tool{"function", map[string]any{"name": name, "description": description, "parameters": map[string]any{"type": "object", "properties": props, "required": required, "additionalProperties": false}}}
}
func str() map[string]string { return map[string]string{"type": "string"} }
func (w *Workspace) Definitions() []Tool {
	t := []Tool{
		tool("list_files", "List up to 200 entries recursively under a workspace directory", map[string]any{"path": str()}, "path"),
		tool("read_file", "Read a bounded range of lines from a text file", map[string]any{"path": str(), "start": map[string]string{"type": "integer"}, "end": map[string]string{"type": "integer"}}, "path"),
		tool("search_codebase", "Find literal text in bounded workspace files", map[string]any{"query": str()}, "query"),
	}
	if !w.Plan {
		t = append(t, tool("write_file", "Write a full file after user approval; path relative to workspace", map[string]any{"path": str(), "content": str()}, "path", "content"), tool("edit_file", "Replace exactly one occurrence of old text with new text after approval", map[string]any{"path": str(), "old": str(), "new": str()}, "path", "old", "new"), tool("run_command", "Run a program with an argv array after user approval; no shell by default", map[string]any{"program": str(), "args": map[string]any{"type": "array", "items": str()}}, "program", "args"))
	}
	return t
}
func (w *Workspace) Execute(ctx context.Context, c ToolCall) string {
	result, e := w.execute(ctx, c)
	if e != nil {
		return "ERROR: " + e.Error()
	}
	return result
}
func (w *Workspace) execute(ctx context.Context, c ToolCall) (string, error) {
	var a struct {
		Path, Content, Old, New, Query, Program string
		Start, End                              int
		Args                                    []string
	}
	if e := json.Unmarshal([]byte(c.Function.Arguments), &a); e != nil {
		return "", e
	}
	switch c.Function.Name {
	case "list_files", "search_codebase":
		root, e := w.resolve(a.Path, false)
		if e != nil {
			return "", e
		}
		var b strings.Builder
		count := 0
		visited := 0
		e = filepath.WalkDir(root, func(p string, d fs.DirEntry, e error) error {
			if ctx.Err() != nil {
				return ctx.Err()
			}
			if e != nil {
				return nil
			}
			rel, _ := filepath.Rel(w.Root, p)
			if d.IsDir() && (sensitive(rel) || d.Name() == "node_modules" || d.Name() == "vendor" || d.Name() == "dist" || d.Name() == "build") {
				return filepath.SkipDir
			}
			if d.Type()&os.ModeSymlink != 0 || sensitive(rel) {
				return nil
			}
			visited++
			if count >= 200 || visited > 10000 || b.Len() > 16<<10 {
				return fs.SkipAll
			}
			if c.Function.Name == "list_files" {
				b.WriteString(rel + "\n")
				count++
				return nil
			}
			if a.Query == "" {
				return fs.SkipAll
			}
			if d.IsDir() {
				return nil
			}
			info, err := d.Info()
			if err != nil || info.Size() > 256<<10 {
				return nil
			}
			raw, err := os.ReadFile(p)
			if err != nil || bytes.Contains(raw, []byte{0}) {
				return nil
			}
			for i, line := range strings.Split(string(raw), "\n") {
				if strings.Contains(line, a.Query) {
					if len(line) > 240 {
						line = line[:240]
					}
					fmt.Fprintf(&b, "%s:%d: %s\n", rel, i+1, line)
					count++
					if count >= 200 || b.Len() > 16<<10 {
						return fs.SkipAll
					}
				}
			}
			return nil
		})
		if e != nil {
			return "", e
		}
		return b.String(), nil
	case "read_file":
		p, e := w.resolve(a.Path, false)
		if e != nil {
			return "", e
		}
		f, e := os.Open(p)
		if e != nil {
			return "", e
		}
		defer f.Close()
		st, e := f.Stat()
		if e != nil || !st.Mode().IsRegular() {
			return "", errors.New("regular file required")
		}
		if a.Start < 1 {
			a.Start = 1
		}
		if a.End < a.Start || a.End > a.Start+199 {
			a.End = a.Start + 199
		}
		var b strings.Builder
		scan := bufio.NewScanner(io.LimitReader(f, 8<<20))
		scan.Buffer(make([]byte, 4096), 128<<10)
		i := 0
		for scan.Scan() {
			i++
			if i < a.Start {
				continue
			}
			if i > a.End || b.Len() > 16<<10 {
				break
			}
			line := scan.Text()
			if len(line) > 2048 {
				line = line[:2048] + " [truncated]"
			}
			fmt.Fprintf(&b, "%d: %s\n", i, line)
		}
		return b.String(), scan.Err()
	case "write_file", "edit_file":
		if w.Plan {
			return "", errors.New("plan mode: writes disabled")
		}
		p, e := w.resolve(a.Path, c.Function.Name == "write_file")
		if e != nil {
			return "", e
		}
		if !w.approved(ctx, c.Function.Name+" "+a.Path) {
			return "", errors.New("user declined")
		}
		// Recheck the path after approval; don't follow a swapped symlink.
		p, e = w.resolve(a.Path, c.Function.Name == "write_file")
		if e != nil {
			return "", e
		}
		content := []byte(a.Content)
		mode := fs.FileMode(0644)
		if st, e := os.Stat(p); e == nil {
			if !st.Mode().IsRegular() || st.Size() > 2<<20 {
				return "", errors.New("not a bounded regular file")
			}
			mode = st.Mode().Perm()
		}
		if c.Function.Name == "edit_file" {
			raw, e := os.ReadFile(p)
			if e != nil {
				return "", e
			}
			if a.Old == "" || bytes.Count(raw, []byte(a.Old)) != 1 {
				return "", errors.New("old text must appear exactly once")
			}
			content = bytes.Replace(raw, []byte(a.Old), []byte(a.New), 1)
		}
		if len(content) > 1<<20 {
			return "", errors.New("write exceeds 1 MiB")
		}
		tmp, e := os.CreateTemp(filepath.Dir(p), ".rimeforge-edit-*")
		if e != nil {
			return "", e
		}
		defer os.Remove(tmp.Name())
		defer tmp.Close()
		if e = tmp.Chmod(mode); e != nil {
			return "", e
		}
		if _, e = tmp.Write(content); e != nil {
			return "", e
		}
		if e = tmp.Sync(); e != nil {
			return "", e
		}
		if e = tmp.Close(); e != nil {
			return "", e
		}
		if e = os.Rename(tmp.Name(), p); e != nil {
			return "", e
		}
		return fmt.Sprintf("Wrote %s (%d bytes)", a.Path, len(content)), nil
	case "run_command":
		if w.Plan {
			return "", errors.New("plan mode: commands disabled")
		}
		if a.Program == "" || len(a.Args) > 128 {
			return "", errors.New("invalid command")
		}
		preview, _ := json.Marshal(append([]string{a.Program}, a.Args...))
		if !w.approved(ctx, "execute "+string(preview)+" (not OS-sandboxed)") {
			return "", errors.New("user declined")
		}
		limit, cancel := context.WithTimeout(ctx, 2*time.Minute)
		defer cancel()
		cmd := exec.CommandContext(limit, a.Program, a.Args...)
		cmd.Dir = w.Root
		var output boundedOutput
		cmd.Stdout = &output
		cmd.Stderr = &output
		e := cmd.Run()
		if e != nil {
			return fmt.Sprintf("Command failed: %s\n%s", e, output.String()), nil
		}
		return "Exit 0\n" + output.String(), nil
	default:
		return "", errors.New("unknown tool")
	}
}
func (w *Workspace) approved(ctx context.Context, description string) bool {
	return w.Approve != nil && ctx.Err() == nil && w.Approve(ctx, description) && ctx.Err() == nil
}

type boundedOutput struct {
	bytes.Buffer
	truncated bool
}

func (b *boundedOutput) Write(p []byte) (int, error) {
	n := min(len(p), max(0, 16<<10-b.Len()))
	b.Buffer.Write(p[:n])
	if n < len(p) {
		b.truncated = true
	}
	return len(p), nil
}
func (b *boundedOutput) String() string {
	if b.truncated {
		return b.Buffer.String() + "\n[output truncated]"
	}
	return b.Buffer.String()
}
