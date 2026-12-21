// Continue Markdown structure on Shift+Enter without overriding Enter-to-send.
export function continueMarkdown(value: string, start: number, end: number): { text: string; cursor: number } | undefined {
	if (start !== end || (start < value.length && value[start] !== "\n")) return
	const lineStart = value.lastIndexOf("\n", start - 1) + 1
	const line = value.slice(lineStart, start)
	let fence = ""
	for (const previous of value.slice(0, lineStart).split("\n")) {
		const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(previous)
		if (!match) continue
		const token = match[1]
		if (!fence) fence = token
		else if (token[0] === fence[0] && token.length >= fence.length && !match[2].trim()) fence = ""
	}
	if (fence || /^ {0,3}(`{3,}|~{3,})/.test(line)) return
	const item = /^([ \t]*)(?:(\d{1,9})([.)])[ \t]+|([-+*])[ \t]+(?:\[([ xX])\](?:[ \t]+|$))?|((?:>[ \t]*)+))/.exec(line)
	if (!item) {
		const indent = /^[ \t]+/.exec(line)?.[0]
		if (!indent || !line.trim()) return
		return { text: value.slice(0, start) + "\n" + indent + value.slice(end), cursor: start + 1 + indent.length }
	}
	if (!line.slice(item[0].length).trim()) {
		return { text: value.slice(0, lineStart) + value.slice(end), cursor: lineStart }
	}
	const [, indent, number, delimiter, bullet, task, quote] = item
	if (number && Number(number) === 999999999) return
	const prefix = number
		? String(Number(number) + 1).padStart(number.length, "0") + delimiter + " "
		: bullet
			? bullet + (task !== undefined ? " [ ] " : " ")
			: quote.trimEnd() + " "
	const insertion = "\n" + indent + prefix
	return { text: value.slice(0, start) + insertion + value.slice(end), cursor: start + insertion.length }
}
