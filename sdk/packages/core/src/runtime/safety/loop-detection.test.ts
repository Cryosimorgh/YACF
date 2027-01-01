import { describe, expect, it } from "vitest";
import {
	createLoopDetectionState,
	detectAlternatingCycle,
	LoopDetectionTracker,
	resetLoopDetectionState,
	toolCallSignature,
} from "./loop-detection";

describe("detectAlternatingCycle", () => {
	it("returns no cycle for empty or short arrays", () => {
		expect(detectAlternatingCycle([])).toEqual({ cycleLength: 0, repetitions: 0 });
		expect(detectAlternatingCycle(["a"])).toEqual({ cycleLength: 0, repetitions: 0 });
		expect(detectAlternatingCycle(["a", "b"])).toEqual({ cycleLength: 0, repetitions: 0 });
		expect(detectAlternatingCycle(["a", "b", "c"])).toEqual({ cycleLength: 0, repetitions: 0 });
	});

	it("detects simple A→B→A→B pattern (2-call cycle)", () => {
		const signatures = ["read", "write", "read", "write", "read", "write"];
		const result = detectAlternatingCycle(signatures);
		expect(result.cycleLength).toBe(2);
		expect(result.repetitions).toBe(3);
	});

	it("detects A→B→C→A→B→C→A→B→C pattern (3-call cycle with 3 repetitions)", () => {
		// Need 9 elements for 3 complete copies of a 3-call cycle
		const signatures = ["read", "write", "test", "read", "write", "test", "read", "write", "test"];
		const result = detectAlternatingCycle(signatures);
		expect(result.cycleLength).toBe(3);
		expect(result.repetitions).toBe(3);
	});

	it("detects A→B→A→B pattern in longer window with noise at start", () => {
		const signatures = ["setup", "init", "read", "write", "read", "write", "read", "write"];
		const result = detectAlternatingCycle(signatures);
		expect(result.cycleLength).toBe(2);
		// With 8 elements, the algorithm finds 4 copies of the 2-call pattern
		expect(result.repetitions).toBe(4);
	});

	it("does not detect cycle when pattern appears only twice (below threshold)", () => {
		// ALTERNATION_MIN_REPEATS is 3, so 2 copies should not trigger
		const signatures = ["read", "write", "read", "write"];
		const result = detectAlternatingCycle(signatures);
		expect(result.cycleLength).toBe(0);
		expect(result.repetitions).toBe(0);
	});

	it("does not detect cycle for non-repeating patterns", () => {
		const signatures = ["a", "b", "c", "d", "e", "f", "g", "h"];
		const result = detectAlternatingCycle(signatures);
		expect(result.cycleLength).toBe(0);
		expect(result.repetitions).toBe(0);
	});

	it("detects identical consecutive calls as a 1-call pattern (handled by consecutive counter)", () => {
		const signatures = ["same", "same", "same", "same", "same", "same"];
		const result = detectAlternatingCycle(signatures);
		// The algorithm detects this as a 2-call cycle because it looks for lengths >= 2
		// Length-1 cycles are also handled by consecutiveIdenticalCount
		expect(result.cycleLength).toBe(2);
		expect(result.repetitions).toBe(3);
	});

	it("detects 4-call cycle A→B→C→D→A→B→C→D→A→B→C→D (3 repetitions)", () => {
		// Need 12 elements for 3 complete copies of a 4-call cycle
		const signatures = ["a", "b", "c", "d", "a", "b", "c", "d", "a", "b", "c", "d"];
		const result = detectAlternatingCycle(signatures);
		expect(result.cycleLength).toBe(4);
		expect(result.repetitions).toBe(3);
	});

	it("prioritizes shortest cycle when multiple patterns exist", () => {
		// A→B→A→B→A→B (cycle length 2, repeats 3 times)
		// Also contains A→B→A→B→A→B→A→B (cycle length 4, repeats 2 times)
		const signatures = ["x", "y", "x", "y", "x", "y", "x", "y"];
		const result = detectAlternatingCycle(signatures);
		expect(result.cycleLength).toBe(2);
		expect(result.repetitions).toBe(4);
	});
});

describe("integration with loop detection state", () => {
	it("tracks signatures in recentSignatures window", () => {
		const state = createLoopDetectionState();

		// Simulate alternating calls: read → write → read → write → read → write
		const calls = [
			{ tool: "read", args: { path: "file1" } },
			{ tool: "write", args: { path: "file2" } },
			{ tool: "read", args: { path: "file1" } },
			{ tool: "write", args: { path: "file2" } },
			{ tool: "read", args: { path: "file1" } },
			{ tool: "write", args: { path: "file2" } },
		];

		for (const call of calls) {
			const signature = toolCallSignature(call.tool, call.args);
			state.recentSignatures.push(signature);
			// Keep window bounded to ALTERNATION_WINDOW (16)
			if (state.recentSignatures.length > 16) {
				state.recentSignatures.shift();
			}
		}

		const cycle = detectAlternatingCycle(state.recentSignatures);
		expect(cycle.cycleLength).toBe(2);
		expect(cycle.repetitions).toBe(3);
	});

	it("resetLoopDetectionState clears recentSignatures", () => {
		const state = createLoopDetectionState();
		state.recentSignatures = ["a", "b", "c", "d"];

		resetLoopDetectionState(state);

		expect(state.recentSignatures).toEqual([]);
		expect(state.consecutiveIdenticalCount).toBe(0);
		expect(state.lastToolName).toBe("");
	});
});

describe("LoopDetectionTracker runtime integration", () => {
	it("detects 3-call cycle through inspect() at runtime", () => {
		const tracker = new LoopDetectionTracker({ softThreshold: 3, hardThreshold: 5 });
		const calls = [
			{ name: "read_file", input: { path: "input.txt" } },
			{ name: "analyze", input: { data: "content" } },
			{ name: "write_file", input: { path: "output.txt" } },
		];

		// Simulate 3 repetitions of the 3-call cycle (9 total calls)
		for (let i = 0; i < 3; i++) {
			for (const call of calls) {
				const verdict = tracker.inspect(call);
				// Should not trigger on first 6 calls (below threshold)
				if (i < 2) {
					expect(verdict.kind).toBe("ok");
				}
			}
		}

		// After 9 calls (3 complete repetitions), should trigger soft warning
		const finalVerdict = tracker.inspect(calls[0]);
		expect(finalVerdict.kind).toBe("soft");
		expect(finalVerdict.message).toContain("3-call pattern");
	});

	it("detects 4-call cycle through inspect() at runtime", () => {
		const tracker = new LoopDetectionTracker({ softThreshold: 3, hardThreshold: 5 });
		const calls = [
			{ name: "read", input: { file: "a" } },
			{ name: "process", input: { file: "a" } },
			{ name: "validate", input: { file: "a" } },
			{ name: "commit", input: { file: "a" } },
		];

		// Simulate 3 repetitions (12 total calls)
		let lastVerdict = { kind: "ok" as const };
		for (let i = 0; i < 3; i++) {
			for (const call of calls) {
				lastVerdict = tracker.inspect(call);
			}
		}

		// After 12 calls (3 complete repetitions), should trigger
		expect(lastVerdict.kind).toBe("soft");
		expect(lastVerdict.message).toContain("4-call pattern");
	});

	it("does not false-positive on different tools with identical arguments", () => {
		const tracker = new LoopDetectionTracker({ softThreshold: 3, hardThreshold: 5 });

		// Different tools reading the same file - should NOT trigger loop detection
		const calls = [
			{ name: "read_file", input: { path: "config.json" } },
			{ name: "grep", input: { pattern: ".*", path: "config.json" } },
			{ name: "read_file", input: { path: "config.json" } },
			{ name: "analyze", input: { path: "config.json" } },
			{ name: "read_file", input: { path: "config.json" } },
			{ name: "validate", input: { path: "config.json" } },
		];

		let verdict = { kind: "ok" as const };
		for (const call of calls) {
			verdict = tracker.inspect(call);
			expect(verdict.kind).toBe("ok");
		}
	});

	it("escalates to hard when alternating pattern exceeds minimum repetitions", () => {
		const tracker = new LoopDetectionTracker({ softThreshold: 3, hardThreshold: 5 });
		const calls = [
			{ name: "tool_a", input: { x: 1 } },
			{ name: "tool_b", input: { y: 2 } },
		];

		// 2-call cycle, need > 3 repetitions for hard escalation
		// 4 repetitions = 8 calls
		let verdict = { kind: "ok" as const };
		for (let i = 0; i < 4; i++) {
			for (const call of calls) {
				verdict = tracker.inspect(call);
			}
		}

		// After 8 calls (4 repetitions), should be hard escalation
		expect(verdict.kind).toBe("hard");
		expect(verdict.message).toContain("2-call pattern");
		expect(verdict.message).toContain("4 times");
	});

	it("allows progress when signatures differ", () => {
		const tracker = new LoopDetectionTracker({ softThreshold: 3, hardThreshold: 5 });

		// Legitimate work: reading different files
		const calls = [
			{ name: "read_file", input: { path: "file1.txt" } },
			{ name: "read_file", input: { path: "file2.txt" } },
			{ name: "read_file", input: { path: "file3.txt" } },
			{ name: "read_file", input: { path: "file4.txt" } },
			{ name: "read_file", input: { path: "file5.txt" } },
			{ name: "read_file", input: { path: "file6.txt" } },
		];

		for (const call of calls) {
			const verdict = tracker.inspect(call);
			expect(verdict.kind).toBe("ok");
		}
	});
});