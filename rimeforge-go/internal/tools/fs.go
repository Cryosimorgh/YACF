package tools

import (
	"context"
	"encoding/json"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"

	"rimeforge-go/internal/llm"
)

const maxToolOutput = 60000 // cap on any tool output sent back to the model

// RegisterFS adds the filesystem tools.
func RegisterFS(r *Registry, workDir string) {
	root := workDir

	r.Add(Tool{
		Def: llm.ToolDef{
			Name:        "read_file",
			Description: "Read a text file. Returns numbered lines. Optional startLine/endLine (1-based, inclusive).",
			Parameters: json.RawMessage(`{
  "type": "object",
  "properties": {
    "path": {"type": "string", "description": "File path (absolute, or relative to the working directory)"},
    "startLine": {"type": "integer"},
    "endLine": {"type": "integer"}
  },
  "required": ["path"]
}`),
		},
		Invoke: func(_ context.Context, args json.RawMessage) (string, error) {
			var a struct {
				Path      string `json:"path"`
				StartLine int    `json:"startLine"`
				EndLine   int    `json:"endLine"`
			}
			if err := DecodeArgs(args, &a); err != nil {
				return "", err
			}
			p := resolvePath(root, a.Path)
			b, err := os.ReadFile(p)
			if err != nil {
				return "", err
			}
			lines := strings.Split(string(b), "\n")
			start := 1
			if a.StartLine > 1 {
				start = a.StartLine
			}
			if start > len(lines) {
				start = len(lines)
			}
			end := len(lines)
			if a.EndLine > 0 && a.EndLine < end {
				end = a.EndLine
			}
			if start > end {
				return fmt.Sprintf("range %d..%d is empty (file has %d lines)", start, end, len(lines)), nil
			}
			var sb strings.Builder
			for i := start - 1; i < end; i++ {
				fmt.Fprintf(&sb, "%5d  %s\n", i+1, lines[i])
			}
			return capOutput(sb.String()), nil
		},
	})

	r.Add(Tool{
		Def: llm.ToolDef{
			Name:        "write_file",
			Description: "Create or overwrite a file with the given content.",
			Parameters: json.RawMessage(`{
  "type": "object",
  "properties": {
    "path": {"type": "string"},
    "content": {"type": "string"}
  },
  "required": ["path", "content"]
}`),
		},
		Invoke: func(_ context.Context, args json.RawMessage) (string, error) {
			var a struct {
				Path    string `json:"path"`
				Content string `json:"content"`
			}
			if err := DecodeArgs(args, &a); err != nil {
				return "", err
			}
			p := resolvePath(root, a.Path)
			if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
				return "", err
			}
			if err := os.WriteFile(p, []byte(a.Content), 0o644); err != nil {
				return "", err
			}
			return fmt.Sprintf("wrote %d bytes to %s", len(a.Content), p), nil
		},
	})

	r.Add(Tool{
		Def: llm.ToolDef{
			Name:        "edit_file",
			Description: "Replace exactly one occurrence of oldText with newText in a file.",
			Parameters: json.RawMessage(`{
  "type": "object",
  "properties": {
    "path": {"type": "string"},
    "oldText": {"type": "string"},
    "newText": {"type": "string"}
  },
  "required": ["path", "oldText", "newText"]
}`),
		},
		Invoke: func(_ context.Context, args json.RawMessage) (string, error) {
			var a struct {
				Path    string `json:"path"`
				OldText string `json:"oldText"`
				NewText string `json:"newText"`
			}
			if err := DecodeArgs(args, &a); err != nil {
				return "", err
			}
			p := resolvePath(root, a.Path)
			b, err := os.ReadFile(p)
			if err != nil {
				return "", err
			}
			s := string(b)
			n := strings.Count(s, a.OldText)
			if n == 0 {
				return fmt.Sprintf("oldText not found in %s", p), nil
			}
			if n > 1 {
				return fmt.Sprintf("oldText matches %d times in %s; provide more context", n, p), nil
			}
			s = s[:strings.Index(s, a.OldText)] + a.NewText + s[strings.Index(s, a.OldText)+len(a.OldText):]
			if err := os.WriteFile(p, []byte(s), 0o644); err != nil {
				return "", err
			}
			return fmt.Sprintf("edited %s (%d bytes written)", p, len(s)), nil
		},
	})

	r.Add(Tool{
		Def: llm.ToolDef{
			Name:        "list_dir",
			Description: "List a directory's entries with type and size.",
			Parameters: json.RawMessage(`{
  "type": "object",
  "properties": {
    "path": {"type": "string", "description": "Directory (defaults to working dir)"},
    "depth": {"type": "integer", "description": "Recursion depth (default 1)"}
  }
}`),
		},
		Invoke: func(_ context.Context, args json.RawMessage) (string, error) {
			var a struct {
				Path  string `json:"path"`
				Depth int    `json:"depth"`
			}
			if err := DecodeArgs(args, &a); err != nil {
				return "", err
			}
			if a.Depth <= 0 {
				a.Depth = 1
			}
			base := root
			if a.Path != "" {
				base = resolvePath(root, a.Path)
			}
			var sb strings.Builder
			count := 0
			_ = filepath.WalkDir(base, func(p string, d fs.DirEntry, err error) error {
				if err != nil {
					return nil
				}
				rel, _ := filepath.Rel(base, p)
				if rel == "." {
					return nil
				}
				depth := strings.Count(rel, string(filepath.Separator)) + 1
				if depth > a.Depth {
					return nil
				}
				line := rel
				if d.IsDir() {
					line += "/"
				} else if info, err := d.Info(); err == nil {
					line += fmt.Sprintf(" (%d)", info.Size())
				}
				sb.WriteString(line + "\n")
				count++
				if count > 500 {
					return fs.SkipAll
				}
				return nil
			})
			if sb.Len() == 0 {
				return "(empty or not found)", nil
			}
			return capOutput(sb.String()), nil
		},
	})

	r.Add(Tool{
		Def: llm.ToolDef{
			Name:        "search_files",
			Description: "Regex search across files under a directory. Returns matching lines with paths.",
			Parameters: json.RawMessage(`{
  "type": "object",
  "properties": {
    "pattern": {"type": "string", "description": "Regular expression (RE2 syntax)"},
    "path": {"type": "string", "description": "Root directory (defaults to working dir)"},
    "glob": {"type": "string", "description": "Only files whose name matches this Go glob, e.g. *.ts"},
    "maxResults": {"type": "integer"}
  },
  "required": ["pattern"]
}`),
		},
		Invoke: func(_ context.Context, args json.RawMessage) (string, error) {
			var a struct {
				Pattern    string `json:"pattern"`
				Path       string `json:"path"`
				Glob       string `json:"glob"`
				MaxResults int    `json:"maxResults"`
			}
			if err := DecodeArgs(args, &a); err != nil {
				return "", err
			}
			re, err := regexp.Compile(a.Pattern)
			if err != nil {
				return "", fmt.Errorf("bad pattern: %w", err)
			}
			if a.MaxResults <= 0 {
				a.MaxResults = 200
			}
			rootDir := root
			if a.Path != "" {
				rootDir = resolvePath(root, a.Path)
			}
			var sb strings.Builder
			found := 0
			_ = filepath.WalkDir(rootDir, func(p string, d fs.DirEntry, err error) error {
				if err != nil {
					return nil
				}
				name := d.Name()
				if d.IsDir() {
					if p != rootDir && (strings.HasPrefix(name, ".") || name == "node_modules" || name == "dist") {
						return fs.SkipDir
					}
					return nil
				}
				if a.Glob != "" {
					match, _ := filepath.Match(a.Glob, name)
					if !match {
						return nil
					}
				}
				b, err := os.ReadFile(p)
				if err != nil || len(b) > 1<<20 {
					return nil
				}
				lines := strings.Split(string(b), "\n")
				for i, line := range lines {
					if re.MatchString(line) {
						rel, _ := filepath.Rel(rootDir, p)
						fmt.Fprintf(&sb, "%s:%d: %s\n", rel, i+1, strings.TrimRight(line, " \t"))
						found++
						if found >= a.MaxResults {
							return fs.SkipAll
						}
					}
				}
				return nil
			})
			if found == 0 {
				return "(no matches)", nil
			}
			return capOutput(sb.String()), nil
		},
	})
}

// FilesTouched reports the file paths a tool call reads/writes/edits, for
// per-session file tracking. Non-file tools return nil.
func FilesTouched(name string, args json.RawMessage) []string {
	var p string
	switch name {
	case "read_file", "write_file", "edit_file":
	default:
		return nil
	}
	var a struct {
		Path string `json:"path"`
	}
	DecodeArgs(args, &a)
	p = a.Path
	if p == "" {
		return nil
	}
	return []string{p}
}

// resolvePath joins a possibly-relative path onto the working directory.
func resolvePath(root, p string) string {
	if filepath.IsAbs(p) {
		return p
	}
	return filepath.Join(root, p)
}

// capOutput truncates long outputs so the context window stays usable.
func capOutput(s string) string {
	if len(s) <= maxToolOutput {
		return s
	}
	return s[:maxToolOutput] + fmt.Sprintf("\n…[truncated, %d chars total]", len(s))
}

// IsWindows reports the current OS.
func IsWindows() bool { return runtime.GOOS == "windows" }
