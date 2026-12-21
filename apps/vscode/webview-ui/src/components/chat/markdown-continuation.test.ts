import { describe, expect, it } from "vitest"
import { continueMarkdown } from "./markdown-continuation"

describe("Markdown list continuation", () => {
	const next = (text: string) => continueMarkdown(text, text.length, text.length)
	it("increments both number styles and preserves nesting", () => {
		expect(next("1) first")).toEqual({ text: "1) first\n2) ", cursor: 12 })
		expect(next("  09. previous")?.text).toBe("  09. previous\n  10. ")
	})
	it("continues bullets, checkboxes and quotes", () => {
		expect(next("- [x] done")?.text).toBe("- [x] done\n- [ ] ")
		expect(next("  + item")?.text).toBe("  + item\n  + ")
		expect(next("> quote")?.text).toBe("> quote\n> ")
	})
	it("exits empty items and leaves normal text/code untouched", () => {
		expect(next("1. item\n2. ")?.text).toBe("1. item\n")
		expect(next("```\n1) code")).toBeUndefined()
		expect(next("plain")).toBeUndefined()
		expect(continueMarkdown("1. hello", 5, 5)).toBeUndefined()
		expect(continueMarkdown("1. hello", 3, 5)).toBeUndefined()
	})
})
