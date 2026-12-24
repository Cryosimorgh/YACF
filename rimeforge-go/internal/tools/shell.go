package tools

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"os/exec"
	"runtime"
	"time"

	"rimeforge-go/internal/llm"
)

// RegisterShell adds the run_command tool.
func RegisterShell(r *Registry, workDir string) {
	r.Add(Tool{
		Def: llm.ToolDef{
			Name: "run_command",
			Description: "Run a shell command (powershell on Windows, /bin/bash elsewhere) " +
				"and return its output. Commands that need follow-up input will hang; " +
				"prefer non-interactive flags. Default timeout is 120s.",
			Parameters: json.RawMessage(`{
  "type": "object",
  "properties": {
    "command": {"type": "string"},
    "cwd": {"type": "string", "description": "Working directory (default: the session's working dir)"},
    "timeoutMs": {"type": "integer"}
  },
  "required": ["command"]
}`),
		},
		Invoke: func(ctx context.Context, args json.RawMessage) (string, error) {
			var a struct {
				Command   string `json:"command"`
				CWD       string `json:"cwd"`
				TimeoutMs int    `json:"timeoutMs"`
			}
			if err := DecodeArgs(args, &a); err != nil {
				return "", err
			}
			if a.TimeoutMs <= 0 {
				a.TimeoutMs = 120000
			}
			cwd := workDir
			if a.CWD != "" {
				cwd = resolvePath(workDir, a.CWD)
			}
			var shell string
			if runtime.GOOS == "windows" {
				shell = "powershell"
			} else {
				shell = "/bin/bash"
			}
			out := new(bytes.Buffer)
			runCtx, cancel := context.WithTimeout(ctx, time.Duration(a.TimeoutMs)*time.Millisecond)
			defer cancel()
			err := execCommandContext(runCtx, shell, a.Command, cwd, out)
			if err != nil {
				if e, ok := err.(*exec.ExitError); ok {
					return capOutput(fmt.Sprintf("exit code %d\n%s", e.ExitCode(), out.String())), nil
				}
				if ctx.Err() != nil {
					return capOutput(fmt.Sprintf("command timed out or was cancelled\n%s", out.String())), nil
				}
				return capOutput(out.String() + "\n" + err.Error()), nil
			}
			return capOutput(out.String()), nil
		},
	})
}

// execCommandContext runs the command in the given shell and streams stdout
// and stderr into out. Split out so it can be tested without a shell.
func execCommandContext(ctx context.Context, shell, command, cwd string, out *bytes.Buffer) error {
	args := []string{}
	if runtime.GOOS == "windows" {
		args = append(args, "-NoProfile", "-Command", command)
	} else {
		args = append(args, "-c", command)
	}
	cmd := exec.CommandContext(ctx, shell, args...)
	cmd.Dir = cwd
	cmd.Stdout = out
	cmd.Stderr = out
	return cmd.Run()
}
