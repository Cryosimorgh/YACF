// Keep the native textarea (selection, IME, clipboard, undo) as the source of truth.
export type DraftSegment = { kind: "text" | "fence" | "code" | "inline"; text: string }

const fenceLine = /^ {0,3}(`{3,}|~{3,})(.*)$/

export function draftSegments(source: string): DraftSegment[] {
	const segments: DraftSegment[] = []
	let fence = ""
	const append = (kind: DraftSegment["kind"], text: string) => {
		if (!text) return
		const previous = segments[segments.length - 1]
		if (previous?.kind === kind) previous.text += text
		else segments.push({ kind, text })
	}
	for (const line of source.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
		const body = line.replace(/\n$/, "")
		const match = fenceLine.exec(body)
		if (fence) {
			const closing = match && match[1][0] === fence[0] && match[1].length >= fence.length && !match[2].trim()
			append(closing ? "fence" : "code", line)
			if (closing) fence = ""
		} else if (match && (match[1][0] !== "`" || !match[2].includes("`"))) {
			fence = match[1]
			append("fence", line)
		} else {
			// Only balanced inline delimiters; never consume arbitrary text after an unclosed inline marker.
			let position = 0
			const inline = /(?<![`\\])(?:`+)(?!`)/g
			let opening: RegExpExecArray | null
			while ((opening = inline.exec(line))) {
				let closing: RegExpExecArray | null
				while ((closing = inline.exec(line)) && closing[0].length !== opening[0].length) {}
				if (!closing) break
				append("text", line.slice(position, opening.index))
				position = closing.index + closing[0].length
				append("inline", line.slice(opening.index, position))
			}
			append("text", line.slice(position))
		}
	}
	return segments
}

export function isInDraftCode(source: string, cursor: number): boolean {
	const before = source.slice(0, cursor)
	let fence = ""
	let onFenceLine = false
	for (const line of before.split("\n")) {
		onFenceLine = false
		const match = fenceLine.exec(line)
		if (!match) continue
		if (fence) {
			if (match[1][0] === fence[0] && match[1].length >= fence.length && !match[2].trim()) {
				fence = ""
				onFenceLine = true
			}
		} else if (match[1][0] !== "`" || !match[2].includes("`")) {
			fence = match[1]
			onFenceLine = true
		}
	}
	if (fence || onFenceLine) return true
	let offset = 0
	for (const segment of draftSegments(source)) {
		const end = offset + segment.text.length
		if (segment.kind === "inline" && cursor > offset && cursor < end) return true
		offset = end
	}
	return false
}

export function escapeDraftText(text: string): string {
	return text.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c] ?? c)
}

export function renderDraftHighlights(source: string, renderText: (text: string) => string): string {
	const html = draftSegments(source).map(({ kind, text }) => {
		if (kind === "text") return renderText(escapeDraftText(text))
		return '<span class="draft-markdown-' + kind + '">' + escapeDraftText(text) + "</span>"
	}).join("")
	return html + (source.endsWith("\n") ? "\n" : "")
}

export function insertDraftFence(source: string, start: number, end: number) {
	const selection = source.slice(start, end)
	let longest = 2
	for (const match of selection.matchAll(/`+/g)) longest = Math.max(longest, match[0].length)
	const marker = "`".repeat(longest + 1)
	const before = start > 0 && source[start - 1] !== "\n" ? "\n\n" : ""
	const after = end < source.length && source[end] !== "\n" ? "\n\n" : "\n"
	const insertion = before + marker + "\n" + selection + "\n" + marker + after
	const cursor = start + before.length + marker.length + 1 + selection.length
	return { text: source.slice(0, start) + insertion + source.slice(end), cursor }
}
