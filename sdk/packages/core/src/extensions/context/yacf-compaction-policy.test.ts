// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { describe, expect, it } from "vitest";
import {
	automaticTarget,
	COMPACTION_TRIGGER_RATIO,
	estimatePreflightBudget,
	reserveOutput,
	shouldRetryAutomaticCompaction,
	targetIncludingNewInput,
	usefulAutomaticCompaction,
} from "./yacf-compaction-policy";

describe("YACF context compaction hysteresis", () => {
	it("targets half the usable budget with a 40 percentage point hysteresis", () => {
		for (const budget of [8_192, 32_000, 128_000, 1_000_000]) {
			const trigger = budget * COMPACTION_TRIGGER_RATIO;
			expect(automaticTarget(budget, trigger)).toBe(Math.floor(budget / 2));
			expect(trigger - automaticTarget(budget, trigger)).toBeGreaterThanOrEqual(budget * 0.399);
		}
	});
	it("suppresses unchanged or slightly grown transcripts after a failed attempt", () => {
		expect(shouldRetryAutomaticCompaction(undefined, 90_000, 100_000)).toBe(true);
		expect(shouldRetryAutomaticCompaction(90_000, 90_000, 100_000)).toBe(false);
		expect(shouldRetryAutomaticCompaction(90_000, 94_999, 100_000)).toBe(false);
		expect(shouldRetryAutomaticCompaction(90_000, 95_000, 100_000)).toBe(true);
	});
	it("rejects empty, ineffective and over-budget results including system/tool overhead", () => {
		expect(usefulAutomaticCompaction(90_000, 0, 8_000, 50_000, 0)).toBe(false);
		expect(usefulAutomaticCompaction(90_000, 90_001, 0, 100_000, 2)).toBe(false);
		expect(usefulAutomaticCompaction(90_000, 43_000, 8_000, 50_000, 2)).toBe(false);
		expect(usefulAutomaticCompaction(90_000, 42_000, 8_000, 50_000, 2)).toBe(true);
	});
});

describe("incoming request preflight", () => {
	it("detects a 69% history plus 40% incoming request before generation", () => {
		const { budget } = estimatePreflightBudget(100_000, 109_000, 69_000, 69_000);
		expect(109_000).toBeGreaterThan(budget * COMPACTION_TRIGGER_RATIO);
		expect(targetIncludingNewInput(budget, budget * 0.9, 40_000)).toBe(50_000);
	});
	it("accounts for underestimated incoming tokens using the previous request estimate", () => {
		const { budget, factor } = estimatePreflightBudget(100_000, 54_500, 34_500, 69_000);
		expect(factor).toBe(2);
		expect(54_500).toBeGreaterThan(budget);
	});
	it("reserves output space without subtracting the same reserve twice", () => {
		expect(reserveOutput(128_000, 128_000, 32_000)).toBe(96_000);
		expect(reserveOutput(96_000, 128_000, 32_000)).toBe(96_000);
		expect(reserveOutput(128_000, 128_000, 128_000)).toBe(0);
	});
	it("relaxes the target for a large prompt but never beyond the hard budget", () => {
		expect(targetIncludingNewInput(100_000, 90_000, 65_000)).toBe(69_096);
		expect(targetIncludingNewInput(100_000, 90_000, 98_000)).toBe(100_000);
	});
	it("bypasses failed-attempt suppression for overflow-risk requests", () => {
		expect(shouldRetryAutomaticCompaction(101_000, 101_000, 100_000, true)).toBe(true);
	});
});
