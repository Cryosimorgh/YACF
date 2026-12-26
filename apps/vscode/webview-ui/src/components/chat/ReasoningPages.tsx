import type { RimeforgeMessage } from "@shared/ExtensionMessage"
import { parseReasoningArchive } from "@shared/reasoningArchive"
import { useEffect, useMemo, useState } from "react"

type Page = { text: string } | { compressed: string }

export async function decodeReasoningPage(encoded: string): Promise<string> {
	const bytes = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0))
	const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))
	const reader = stream.getReader()
	const buffer = new Uint8Array(32_768)
	let used = 0
	try {
		while (true) {
			const { done, value } = await reader.read()
			if (done) break
			if (used + value.byteLength > buffer.length) throw new Error("Invalid reasoning page")
			buffer.set(value, used)
			used += value.byteLength
		}
	} finally {
		await reader.cancel().catch(() => {})
		reader.releaseLock()
	}
	const view = new DataView(buffer.buffer, 0, used)
	if (view.byteLength % 2) throw new Error("Invalid reasoning page")
	const units = new Uint16Array(view.byteLength / 2)
	for (let i = 0; i < units.length; i++) units[i] = view.getUint16(i * 2, true)
	return String.fromCharCode(...units)
}

/** Mounted only while expanded. Only the selected page is ever inflated. */
export function ReasoningPages({ messages, streaming }: { messages: RimeforgeMessage[]; streaming: boolean }) {
	const pages = useMemo(() => {
		const result: Page[] = []
		for (const message of messages) {
			const archive = parseReasoningArchive(message.reasoning)
			if (archive) {
				for (const compressed of archive.pages) result.push({ compressed })
				if (archive.tail) result.push({ text: message.text ?? "" })
			} else if (message.text) result.push({ text: message.text })
		}
		return result
	}, [messages])
	const [selected, setSelected] = useState<number | undefined>()
	const index = Math.min(selected ?? (streaming ? pages.length - 1 : 0), pages.length - 1)
	const page = pages[index]
	const compressed = page && "compressed" in page ? page.compressed : undefined
	const [decoded, setDecoded] = useState<{ source: string; text: string }>()
	useEffect(() => {
		let cancelled = false
		setDecoded(undefined)
		if (compressed) {
			decodeReasoningPage(compressed).then(
				(text) => {
					if (!cancelled) setDecoded({ source: compressed, text })
				},
				() => {
					if (!cancelled)
						setDecoded({
							source: compressed,
							text: "Unable to decompress this reasoning section.",
						})
				},
			)
		}
		return () => {
			cancelled = true
		}
	}, [compressed])
	const text = page && "text" in page ? page.text : decoded && decoded.source === compressed ? decoded.text : "Loading section…"
	return (
		<div className="text-description text-sm min-w-0">
			<div className="flex items-center gap-2 mb-1">
				<button type="button" disabled={index <= 0} onClick={() => setSelected(index - 1)}>
					Previous
				</button>
				<label>
					Section{" "}
					<select aria-label="Thinking section" value={index} onChange={(e) => setSelected(Number(e.target.value))}>
						{pages.map((_, i) => (
							<option key={i} value={i}>
								{i + 1} of {pages.length}
							</option>
						))}
					</select>
				</label>
				<button type="button" disabled={index >= pages.length - 1} onClick={() => setSelected(index + 1)}>
					Next
				</button>
				{streaming && (
					<button type="button" onClick={() => setSelected(undefined)}>
						Live
					</button>
				)}
			</div>
			<div className="max-h-[200px] overflow-y-auto whitespace-pre-wrap break-words select-text">{text}</div>
		</div>
	)
}
