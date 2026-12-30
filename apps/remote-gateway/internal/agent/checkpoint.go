package agent

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

// CheckpointManager handles git-based workspace snapshots for safety and rollback.
type CheckpointManager struct {
	workspace *Workspace
	sessionID int64
	enabled   bool
}

// NewCheckpointManager creates a checkpoint manager for the workspace.
// It checks if git is available and the workspace is a git repository.
func NewCheckpointManager(ws *Workspace, sessionID int64) (*CheckpointManager, error) {
	cm := &CheckpointManager{
		workspace: ws,
		sessionID: sessionID,
	}

	// Check if git is available
	if _, err := exec.LookPath("git"); err != nil {
		return cm, nil // Git not available, checkpoints disabled
	}

	// Check if workspace is a git repo
	gitDir := filepath.Join(ws.Root, ".git")
	if st, err := os.Stat(gitDir); err != nil || !st.IsDir() {
		return cm, nil // Not a git repo, checkpoints disabled
	}

	cm.enabled = true
	return cm, nil
}

// IsEnabled returns true if checkpoint system is available.
func (cm *CheckpointManager) IsEnabled() bool {
	return cm.enabled
}

// Snapshot creates a git commit capturing the current workspace state.
// Returns the commit hash or empty string if checkpointing failed.
func (cm *CheckpointManager) Snapshot(ctx context.Context, description string) (string, error) {
	if !cm.enabled {
		return "", nil
	}

	// Stage all changes
	if err := cm.runGit(ctx, "add", "-A"); err != nil {
		return "", fmt.Errorf("checkpoint stage failed: %w", err)
	}

	// Check if there are changes to commit
	out, err := cm.runGitOutput(ctx, "diff", "--cached", "--quiet")
	if err == nil && out == "" {
		// No changes, nothing to commit
		return "", nil
	}

	// Create commit with timestamp
	timestamp := time.Now().Format("2006-01-02 15:04:05")
	msg := fmt.Sprintf("RimeForge checkpoint: %s [%s]", description, timestamp)

	if err := cm.runGit(ctx, "commit", "-m", msg); err != nil {
		return "", fmt.Errorf("checkpoint commit failed: %w", err)
	}

	// Get the commit hash
	hash, err := cm.runGitOutput(ctx, "rev-parse", "HEAD")
	if err != nil {
		return "", fmt.Errorf("checkpoint hash failed: %w", err)
	}

	return strings.TrimSpace(hash), nil
}

// Restore reverts the workspace to a specific checkpoint commit.
func (cm *CheckpointManager) Restore(ctx context.Context, commitHash string) error {
	if !cm.enabled {
		return fmt.Errorf("checkpoint system not available")
	}

	if commitHash == "" {
		return fmt.Errorf("invalid commit hash")
	}

	// Reset working directory to the checkpoint
	if err := cm.runGit(ctx, "reset", "--hard", commitHash); err != nil {
		return fmt.Errorf("checkpoint restore failed: %w", err)
	}

	return nil
}

// Diff returns a unified diff between a checkpoint and current state.
func (cm *CheckpointManager) Diff(ctx context.Context, commitHash string) (string, error) {
	if !cm.enabled {
		return "", fmt.Errorf("checkpoint system not available")
	}

	if commitHash == "" {
		return "", fmt.Errorf("invalid commit hash")
	}

	out, err := cm.runGitOutput(ctx, "diff", commitHash)
	if err != nil {
		return "", fmt.Errorf("checkpoint diff failed: %w", err)
	}

	return out, nil
}

// ListCheckpoints returns recent checkpoint commits for this session.
func (cm *CheckpointManager) ListCheckpoints(ctx context.Context, limit int) ([]Checkpoint, error) {
	if !cm.enabled {
		return nil, nil
	}

	if limit <= 0 {
		limit = 10
	}

	out, err := cm.runGitOutput(ctx, "log", "--oneline", "--max-count="+fmt.Sprintf("%d", limit), "--grep=RimeForge checkpoint")
	if err != nil {
		return nil, fmt.Errorf("checkpoint list failed: %w", err)
	}

	var checkpoints []Checkpoint
	lines := strings.Split(strings.TrimSpace(out), "\n")
	for _, line := range lines {
		if line == "" {
			continue
		}
		parts := strings.SplitN(line, " ", 2)
		if len(parts) < 2 {
			continue
		}
		checkpoints = append(checkpoints, Checkpoint{
			Hash:        parts[0],
			Description: parts[1],
		})
	}

	return checkpoints, nil
}

// Checkpoint represents a saved workspace snapshot.
type Checkpoint struct {
	Hash        string
	Description string
}

// runGit executes a git command in the workspace directory.
func (cm *CheckpointManager) runGit(ctx context.Context, args ...string) error {
	cmd := exec.CommandContext(ctx, "git", args...)
	cmd.Dir = cm.workspace.Root
	return cmd.Run()
}

// runGitOutput executes a git command and returns its stdout.
func (cm *CheckpointManager) runGitOutput(ctx context.Context, args ...string) (string, error) {
	cmd := exec.CommandContext(ctx, "git", args...)
	cmd.Dir = cm.workspace.Root
	out, err := cmd.Output()
	return string(out), err
}