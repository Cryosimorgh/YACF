// Package git wraps the local git binary for the GUI's change panel:
// status, per-file diff, and a small set of actions. No dependencies.
package git

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"strings"
	"time"
)

// Status is the working-tree state the GUI renders.
type Status struct {
	Branch  string   `json:"branch,omitempty"`
	Ahead   int      `json:"ahead,omitempty"`
	Behind  int      `json:"behind,omitempty"`
	Staged  []string `json:"staged"`
	Modified []string `json:"modified"`
	Untracked []string `json:"untracked"`
}

// Client runs git in one working directory.
type Client struct{ WorkDir string }

func (c *Client) run(args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, "git", args...).CombinedOutput()
	if err != nil {
		return "", fmt.Errorf("%w: %s", err, strings.TrimSpace(string(out)))
	}
	return string(out), nil
}

func splitLines(s string) []string {
	s = strings.TrimSpace(s)
	if s == "" {
		return nil
	}
	return strings.Split(s, "\n")
}

// Status reports branch, ahead/behind, and the staged/modified/untracked lists.
func (c *Client) Status() (*Status, error) {
	if _, err := os.Stat(c.WorkDir); err != nil {
		return nil, fmt.Errorf("workdir not found: %s", c.WorkDir)
	}
	branch, _ := c.run("rev-parse", "--abbrev-ref", "HEAD")
	st, err := c.run("status", "--porcelain")
	if err != nil {
		return nil, err // not a git repo or git missing → surfaced to the UI
	}
	res := &Status{Branch: strings.TrimSpace(branch), Staged: []string{}, Modified: []string{}, Untracked: []string{}}
	for _, line := range splitLines(st) {
		if len(line) < 4 {
			continue
		}
		x, y := string(line[0]), string(line[1])
		name := line[3:]
		if y == "?" {
			res.Untracked = append(res.Untracked, name)
			continue
		}
		if x != " " && x != "?" {
			res.Staged = append(res.Staged, name)
		}
		if y != " " && y != "?" {
			res.Modified = append(res.Modified, name)
		}
	}
	if ab, _ := c.run("rev-list", "--left-right", "--count", "HEAD...@{u}"); ab != "" {
		if a, b, ok := strings.Cut(ab, "\t"); ok {
			fmt.Sscanf(a, "%d", &res.Ahead)
			fmt.Sscanf(b, "%d", &res.Behind)
		}
	}
	return res, nil
}

// Diff returns the unified diff for one file ("--staged" when staged).
func (c *Client) Diff(path string, staged bool) (string, error) {
	args := []string{"diff"}
	if staged {
		args = append(args, "--staged")
	}
	return c.run(append(args, "--", path)...)
}

// Action runs one of pull, push, stage, unstage, commit (message arg
// required) or discard on the given path.
func (c *Client) Action(action, path, message string) (string, error) {
	switch action {
	case "pull":
		return c.run("pull")
	case "push":
		return c.run("push")
	case "stage":
		_, err := c.run("add", "--", path)
		return "staged", err
	case "unstage":
		_, err := c.run("reset", "--", path)
		return "unstaged", err
	case "discard":
		_, err := c.run("restore", "--", path)
		return "discarded", err
	case "commit":
		if strings.TrimSpace(message) == "" {
			return "", fmt.Errorf("commit message required")
		}
		out, err := c.run("commit", "-m", message, "--", path)
		if err != nil {
			return "", fmt.Errorf("nothing to commit or %w", err)
		}
		return out, nil
	default:
		return "", fmt.Errorf("unknown action %q", action)
	}
}
