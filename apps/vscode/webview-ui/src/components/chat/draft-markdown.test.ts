import { describe, expect, it } from "vitest"
import { draftSegments, escapeDraftText, insertDraftFence, isInDraftCode, renderDraftHighlights } from "./draft-markdown"

describe("draft Markdown", () => {
	it("preserves raw input including an unclosed fence and blank lines", () => {
		const source = "intro\n```ts\n<body>\n\nlast"
		expect(draftSegments(source).map(s => s.text).join("")).toBe(source)
		expect(renderDraftHighlights(source, text => text)).toContain("&lt;body&gt;")
		expect(renderDraftHighlights(source, text => text)).not.toContain("<body>")
		expect(isInDraftCode(source, source.length)).toBe(true)
	})
	it("handles regular and longer fences, plus inline code", () => {
		const source = "````\n```\ncode\n````\nnext `x`"
		expect(draftSegments(source).filter(s => s.kind === "code").map(s => s.text).join("")).toBe("```\ncode\n")
		expect(draftSegments(source).some(s => s.kind === "inline")).toBe(true)
		expect(isInDraftCode("~~~\n",4)).toBe(true)
		expect(isInDraftCode("~~~\na\n~~~\n",10)).toBe(false)
		expect(isInDraftCode("`a`",3)).toBe(false)
	})
	it("does not call the mention/command renderer for code", () => {
		const input = "@outside\n```\n@inside /command\n```\n"
		const result = renderDraftHighlights(input, text => "<b>" + text + "</b>")
		expect(result).toContain("<b>@outside")
		expect(result).not.toContain("<b>@inside")
		expect(escapeDraftText("<&>")).toBe("&lt;&amp;&gt;")
	})
	it("wraps selections using a fence longer than existing backticks", () => {
		const source = "```\nexample\n```"
		const edit = insertDraftFence(source, 0, source.length)
		expect(edit.text).toBe("````\n" + source + "\n````\n")
		expect(edit.cursor).toBe(5 + source.length)
	})
})
