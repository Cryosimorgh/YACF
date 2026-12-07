// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { describe, expect, it } from "vitest"
import { applyYacfReasoningStyle, normalizeYacfReasoningStyle, YACF_REASONING_STYLES } from "./yacf-reasoning-style"

describe("YACF reasoning style", () => {
	it("adds no prompt overhead for Native or migrated profiles", () => {
		expect(applyYacfReasoningStyle("original", normalizeYacfReasoningStyle(undefined))).toBe("original")
	})
	it.each(YACF_REASONING_STYLES.filter((style) => style !== "native"))("preserves the original system instructions for %s", (style) => {
		const result = applyYacfReasoningStyle("original", style)
		expect(result.startsWith("original\n\n")).toBe(true)
		expect(result).toContain("verification steps")
		expect(result).toContain("final answers and code clear and complete")
	})
	it("escalates adaptive reasoning when correctness requires it", () => {
		expect(applyYacfReasoningStyle("", "adaptive")).toContain("Escalate detail on uncertainty")
		expect(() => normalizeYacfReasoningStyle("unknown")).toThrow()
	})
})
