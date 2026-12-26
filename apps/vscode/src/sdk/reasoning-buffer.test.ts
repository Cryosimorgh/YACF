import { gunzipSync } from "node:zlib"
import { describe, expect, it } from "vitest"
import { parseReasoningArchive, REASONING_PAGE_SIZE } from "../shared/reasoningArchive"
import { archiveReasoning, ReasoningBuffer } from "./reasoning-buffer"

function restore(message: { text: string; reasoning: string }): string {
	const archive = parseReasoningArchive(message.reasoning)
	if (!archive) return message.text
	return (
		archive.pages.map((page) => gunzipSync(Buffer.from(page, "base64")).toString("utf16le")).join("") + (archive.tail ? message.text : "")
	)
}

describe("reasoning UI storage", () => {
	it("keeps short and legacy reports unchanged", () => {
		expect(archiveReasoning("short")).toEqual({
			text: "short",
			reasoning: "short",
		})
		expect(parseReasoningArchive("legacy")).toBeUndefined()
	})
	it("round-trips arbitrary UTF-16, including boundary-spanning emoji", () => {
		const report = "a".repeat(REASONING_PAGE_SIZE - 1) + "😀" + "β".repeat(REASONING_PAGE_SIZE * 2) + "\ud800"
		const message = archiveReasoning(report)
		expect(message.text.length).toBeLessThanOrEqual(4096)
		expect(restore(message)).toBe(report)
	})
	it("preserves streamed sections and unfinished tail, while bounding the live preview", () => {
		const buffer = new ReasoningBuffer()
		let full = ""
		for (let i = 0; i < 3000; i++) {
			const delta = `Reasoning step ${i}: inspect the file.\n`
			full += delta
			expect(buffer.append(delta).length).toBeLessThanOrEqual(REASONING_PAGE_SIZE)
		}
		expect(restore(buffer.partial())).toBe(full)
		expect(restore(buffer.finalize())).toBe(full)
	})
	it("coalesces large streams and cuts cumulative payload on a 1 MiB simulated report", () => {
		const buffer = new ReasoningBuffer()
		let originalBytes = 0
		let optimizedBytes = 0
		let length = 0
		for (let i = 0; i < 32_768; i++) {
			const delta = `step ${String(i).padStart(6, "0")}: inspect and verify.\n`
			length += delta.length
			originalBytes += 2 * length
			buffer.append(delta)
			if (buffer.shouldPublish(i * 10)) {
				const partial = buffer.partial()
				optimizedBytes += partial.text.length + partial.reasoning.length
			}
		}
		const final = buffer.finalize()
		optimizedBytes += final.text.length + final.reasoning.length
		expect(optimizedBytes / originalBytes).toBeLessThan(0.03)
		expect(restore(final).length).toBe(length)
		console.log({
			length,
			originalBytes,
			optimizedBytes,
			reduction: 1 - optimizedBytes / originalBytes,
		})
	})
})
