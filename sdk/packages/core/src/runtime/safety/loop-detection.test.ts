import { describe, expect, it } from "vitest";
import {
	createLoopDetectionState,
	detectAlternatingCycle,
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