import { describe, expect, it } from "vitest";
import { automaticTarget, COMPACTION_TRIGGER_RATIO, shouldRetryAutomaticCompaction, usefulAutomaticCompaction } from "./yacf-compaction-policy";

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
