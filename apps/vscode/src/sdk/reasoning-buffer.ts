import { gzipSync } from "node:zlib"
import { REASONING_ARCHIVE_PREFIX, REASONING_PAGE_SIZE } from "../shared/reasoningArchive"

/** UI-only buffer: seal pages once, rather than concatenating an ever-growing
 * raw string on each token. Keep the active tail bounded and preserve Unicode. */
export class ReasoningBuffer {
	private pages: string[] = []
	private tail = ""
	private lastPublished = 0
	private cachedArchive: string | undefined

	append(delta: string): string {
		this.tail += delta
		while (this.tail.length > REASONING_PAGE_SIZE) {
			let end = REASONING_PAGE_SIZE
			const last = this.tail.charCodeAt(end - 1)
			if (last >= 0xd800 && last <= 0xdbff) end--
			this.pages.push(this.compress(this.tail.slice(0, end)))
			this.cachedArchive = undefined
			this.tail = this.tail.slice(end)
		}
		return this.tail
	}

	/** Short reports retain the legacy live display; long reports are rate-limited. */
	shouldPublish(now = Date.now()): boolean {
		if (!this.pages.length || !this.cachedArchive || now - this.lastPublished >= 250) {
			this.lastPublished = now
			return true
		}
		return false
	}

	partial(): { text: string; reasoning: string } {
		if (!this.pages.length) return { text: this.tail, reasoning: this.tail }
		this.cachedArchive ??= REASONING_ARCHIVE_PREFIX + JSON.stringify({ pages: this.pages, tail: true })
		return { text: this.tail, reasoning: this.cachedArchive }
	}

	finalize(): { text: string; reasoning: string } {
		if (!this.pages.length) return this.partial()
		const pages = this.tail ? [...this.pages, this.compress(this.tail)] : this.pages
		return {
			text: this.tail.slice(-4096) || "Archived reasoning",
			reasoning: REASONING_ARCHIVE_PREFIX + JSON.stringify({ pages, tail: false }),
		}
	}

	private compress(text: string): string {
		// Store UTF-16LE so even unpaired code units round-trip exactly.
		return gzipSync(Buffer.from(text, "utf16le"), { level: 3 }).toString("base64")
	}
}

export function archiveReasoning(text: string): {
	text: string
	reasoning: string
} {
	const buffer = new ReasoningBuffer()
	buffer.append(text)
	return buffer.finalize()
}
