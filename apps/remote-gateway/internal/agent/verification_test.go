package agent

import (
	"strings"
	"testing"
)

// TestBuildVerificationReport_ExitCodeParsing verifies that BuildVerificationReport
// correctly parses the "Exit 0" prefix from successful commands, rather than using
// heuristic string matching.
func TestBuildVerificationReport_ExitCodeParsing(t *testing.T) {
	store, e := OpenStore(t.TempDir())
	if e != nil {
		t.Fatal(e)
	}
	defer store.Close()

	session, _ := store.NewSession("test", "test task")

	// Add a successful build command
	store.Append(session, Message{
		Role: "assistant",
		ToolCalls: []ToolCall{
			{
				ID:   "call1",
				Type: "function",
				Function: Function{
					Name:      "run_commands",
					Arguments: `{"commands":["bun test"]}`,
				},
			},
		},
	})
	store.Append(session, Message{
		Role:       "tool",
		ToolCallID: "call1",
		Content:    "Exit 0\nBuild complete",
	})

	runner := Runner{Store: store}
	report := runner.BuildVerificationReport(session)

	if report == "" {
		t.Fatal("Expected verification report to contain successful command")
	}

	if !strings.Contains(report, "bun test") {
		t.Errorf("Expected report to mention 'bun test', got: %s", report)
	}
}

// TestBuildVerificationReport_RejectsFailedCommands verifies that BuildVerificationReport
// rejects commands that don't have "Exit 0" prefix.
func TestBuildVerificationReport_RejectsFailedCommands(t *testing.T) {
	store, e := OpenStore(t.TempDir())
	if e != nil {
		t.Fatal(e)
	}
	defer store.Close()

	session, _ := store.NewSession("test", "test task")

	// Add a failed command
	store.Append(session, Message{
		Role: "assistant",
		ToolCalls: []ToolCall{
			{
				ID:   "call1",
				Type: "function",
				Function: Function{
					Name:      "run_commands",
					Arguments: `{"commands":["bun run test"]}`,
				},
			},
		},
	})
	store.Append(session, Message{
		Role:       "tool",
		ToolCallID: "call1",
		Content:    "Command failed: exit status 1\nFAIL tests",
	})

	runner := Runner{Store: store}
	report := runner.BuildVerificationReport(session)

	if report != "" {
		t.Errorf("Expected empty report for failed command, got: %s", report)
	}
}

// TestFinalVerificationGuard_UsesReport verifies that FinalVerificationGuard
// checks the actual report content, not just the boolean flag.
func TestFinalVerificationGuard_UsesReport(t *testing.T) {
	runner := Runner{
		VerificationRequired: true,
		VerificationPassed:   false,
	}

	// Test 1: Empty report should fail
	guardMsg := runner.FinalVerificationGuard("")
	if guardMsg == "" {
		t.Error("Expected guard message for empty report")
	}

	// Test 2: Non-empty report should pass
	runner.VerificationPassed = true
	guardMsg = runner.FinalVerificationGuard("bun run build; bun run test")
	if guardMsg != "" {
		t.Errorf("Expected no guard message for valid report, got: %s", guardMsg)
	}
}

// TestVerificationIntegration tests the full verification flow with exit codes.
func TestVerificationIntegration(t *testing.T) {
	store, e := OpenStore(t.TempDir())
	if e != nil {
		t.Fatal(e)
	}
	defer store.Close()

	session, _ := store.NewSession("test", "test task")

	runner := Runner{
		Store:                store,
		VerificationRequired: true,
		VerificationPassed:   false,
	}

	// Initially, verification should fail
	report := runner.BuildVerificationReport(session)
	guardMsg := runner.FinalVerificationGuard(report)
	if guardMsg == "" {
		t.Error("Expected verification to fail initially")
	}

	// Add successful command
	store.Append(session, Message{
		Role: "assistant",
		ToolCalls: []ToolCall{
			{
				ID:   "call1",
				Type: "function",
				Function: Function{
					Name:      "run_commands",
					Arguments: `{"commands":["bun test"]}`,
				},
			},
		},
	})
	store.Append(session, Message{
		Role:       "tool",
		ToolCallID: "call1",
		Content:    "Exit 0\nBuild successful",
	})

	// Now verification should pass
	report = runner.BuildVerificationReport(session)
	guardMsg = runner.FinalVerificationGuard(report)
	if guardMsg != "" {
		t.Errorf("Expected verification to pass after successful command, got guard: %s", guardMsg)
	}
}