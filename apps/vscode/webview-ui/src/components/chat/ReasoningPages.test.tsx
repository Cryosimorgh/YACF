import { Blob } from "node:buffer"
import { gzipSync } from "node:zlib"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"
import { REASONING_ARCHIVE_PREFIX } from "@shared/reasoningArchive"
import { decodeReasoningPage, ReasoningPages } from "./ReasoningPages"

describe("reasoning page decoding", () => {
	beforeEach(() => vi.stubGlobal("Blob", Blob))
	afterEach(() => vi.unstubAllGlobals())
	it("inflates a selected page losslessly, including non-BMP characters", async () => {
		const text = "Thinking: α 😀\n".repeat(1000) + "\ud800"
		const encoded = gzipSync(Buffer.from(text, "utf16le")).toString("base64")
		expect(await decodeReasoningPage(encoded)).toBe(text)
	})
	it("rejects an oversized page rather than inflating an unbounded document", async () => {
		const encoded = gzipSync(Buffer.from("x".repeat(40_000), "utf16le")).toString("base64")
		await expect(decodeReasoningPage(encoded)).rejects.toThrow("Invalid reasoning page")
	})
	it("shows only the selected archived section and switches on demand", async () => {
		const pages = ["first page", "second page"].map((text) => gzipSync(Buffer.from(text, "utf16le")).toString("base64"))
		render(<ReasoningPages streaming={false} messages={[{ ts: 1, type: "say", say: "reasoning", text: "preview", reasoning: REASONING_ARCHIVE_PREFIX + JSON.stringify({ pages, tail: false }) }]} />)
		expect(await screen.findByText("first page")).toBeTruthy()
		expect(screen.queryByText("second page")).toBeNull()
		fireEvent.change(screen.getByLabelText("Thinking section"), { target: { value: "1" } })
		expect(await screen.findByText("second page")).toBeTruthy()
		expect(screen.queryByText("first page")).toBeNull()
	})

})
