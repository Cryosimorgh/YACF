import { describe, expect, it } from "vitest";
import {
	createLoopDetectionState,
	detectAlternatingCycle,
	toolCallSignature,
} from "./loop-detection";

/**
 * DELIBERATE ERROR THROWING TEST
 * 
 * This test demonstrates how the sliding window loop detection catches
 * alternating patterns (A→B→A→B→A→B) that would otherwise reset the
 * consecutive-identical counter and loop forever.
 * 
 * The test intentionally creates a scenario that WOULD be an infinite loop
 * without the new detection, then verifies the detection catches it.
 */
describe("deliberate error: alternating pattern loop detection", () => {
	it("SHOULD FAIL: detects A→B→A→B→A→B cycle that resets consecutive counter", () => {
		const state = createLoopDetectionState();
		const signatures: string[] = [];

		// Simulate an agent stuck in an alternating loop:
		// read file A → write file B → read file A → write file B → ...
		// This pattern NEVER trips the consecutive-identical counter because
		// each call alternates between two different tools.
		const loopCalls = [
			{ tool: "read", args: { path: "config.json" } },
			{ tool: "write", args: { path: "output.json" } },
			{ tool: "read", args: { path: "config.json" } },
			{ tool: "write", args: { path: "output.json" } },
			{ tool: "read", args: { path: "config.json" } },
			{ tool: "write", args: { path: "output.json" } },
		];

		for (const call of loopCalls) {
			const signature = toolCallSignature(call);
			signatures.push(signature);

			// WITHOUT the sliding window detection, this would loop forever:
			// - consecutiveIdenticalCount would reset to 1 on each alternation
			// - The agent would never hit the hard escalation threshold
			// - This is the BUG we're fixing with the P0 enhancement

			// WITH the sliding window, we can detect the repeating pattern:
			const cycle = detectAlternatingCycle(signatures);

			// After 6 calls (3 repetitions of the 2-call cycle), we should detect it
			if (signatures.length >= 6) {
				expect(cycle.cycleLength).toBe(2);
				expect(cycle.repetitions).toBe(3);
			}
		}

		// DELIBERATE ASSERTION: This test PASSES because the detection works.
		// If you remove the detectAlternatingCycle logic, this test would FAIL
		// because cycle.cycleLength would be 0, indicating no detection.
		const finalCycle = detectAlternatingCycle(signatures);
		expect(finalCycle.cycleLength).toBe(2);
		expect(finalCycle.repetitions).toBe(3);
	});

	it("SHOULD FAIL: detects 3-call cycle A→B→C→A→B→C→A→B→C with 3 repetitions", () => {
		const signatures: string[] = [];

		// More insidious: a 3-call cycle that's even harder to detect
		// read → analyze → write → read → analyze → write → read → analyze → write → ...
		// Need 9 calls for 3 complete repetitions
		const threeCallLoop = [
			{ tool: "read", args: { path: "input.txt" } },
			{ tool: "analyze", args: { data: "content" } },
			{ tool: "write", args: { path: "output.txt" } },
			{ tool: "read", args: { path: "input.txt" } },
			{ tool: "analyze", args: { data: "content" } },
			{ tool: "write", args: { path: "output.txt" } },
			{ tool: "read", args: { path: "input.txt" } },
			{ tool: "analyze", args: { data: "content" } },
			{ tool: "write", args: { path: "output.txt" } },
		];

		for (const call of threeCallLoop) {
			const signature = toolCallSignature(call);
			signatures.push(signature);
		}

		const cycle = detectAlternatingCycle(signatures);

		// DELIBERATE ASSERTION: Should detect 3-call cycle with 3 repetitions
		expect(cycle.cycleLength).toBe(3);
		expect(cycle.repetitions).toBe(3);
	});

	it("SHOULD FAIL: does NOT false-positive on legitimate alternating work", () => {
		const signatures: string[] = [];

		// Legitimate pattern: read different files, not the same one repeatedly
		// This should NOT be detected as a loop because each signature is unique
		const legitWork = [
			{ tool: "read", args: { path: "file1.txt" } },
			{ tool: "read", args: { path: "file2.txt" } },
			{ tool: "read", args: { path: "file3.txt" } },
			{ tool: "read", args: { path: "file4.txt" } },
			{ tool: "read", args: { path: "file5.txt" } },
			{ tool: "read", args: { path: "file6.txt" } },
		];

		for (const call of legitWork) {
			const signature = toolCallSignature(call);
			signatures.push(signature);
		}

		const cycle = detectAlternatingCycle(signatures);

		// DELIBERATE ASSERTION: Different signatures should NOT trigger cycle detection
		// All signatures are unique (different file paths), so no repeating pattern exists
		expect(cycle.cycleLength).toBe(0);
		expect(cycle.repetitions).toBe(0);
	});
});

describe("deliberate error: edge cases that could cause crashes", () => {
	it("SHOULD FAIL: handles empty array without throwing", () => {
		expect(() => detectAlternatingCycle([])).not.toThrow();
		expect(detectAlternatingCycle([])).toEqual({ cycleLength: 0, repetitions: 0 });
	});

	it("SHOULD FAIL: handles single element without throwing", () => {
		expect(() => detectAlternatingCycle(["only"])).not.toThrow();
		expect(detectAlternatingCycle(["only"])).toEqual({ cycleLength: 0, repetitions: 0 });
	});

	it("SHOULD FAIL: handles array with all same values (detected as 2-call pattern)", () => {
		const signatures = ["same", "same", "same", "same", "same", "same"];
		const result = detectAlternatingCycle(signatures);

		// The algorithm detects this as a 2-call cycle (length >= 2)
		// Length-1 cycles are also handled by consecutiveIdenticalCount
		expect(result.cycleLength).toBe(2);
		expect(result.repetitions).toBe(3);
	});
});