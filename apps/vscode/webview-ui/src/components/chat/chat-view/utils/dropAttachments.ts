// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
/** Normalize VS Code workbench and OS drag payloads before the event expires. */
export const ATTACH_URIS_EVENT = "rimeforge.attach-uris"

function fileUri(value: string): string | undefined {
	const text = value.trim().replace(/^"([^"\r\n]+)"$/, "$1")
	if (/^(?:file|vscode-file|vscode-remote):\/\//i.test(text)) return text
	const encodePath = (path: string) => path.split("/").map(encodeURIComponent).join("/")
	if (/^[a-z]:[\\/]/i.test(text)) return "file:///" + text.slice(0, 2) + encodePath(text.slice(2).replace(/\\/g, "/"))
	if (/^\\\\[^\\]+\\[^\\]+/.test(text)) return "file://" + encodePath(text.slice(2).replace(/\\/g, "/"))
	if (/^\/[^/]/.test(text)) return "file://" + encodePath(text)
	return undefined
}

function resourceUris(raw: string): string[] {
	if (!raw) return []
	try {
		const parsed: unknown = JSON.parse(raw)
		if (Array.isArray(parsed)) return parsed.flatMap((entry: unknown) => {
			if (typeof entry === "string") return fileUri(entry) ?? []
			if (!entry || typeof entry !== "object") return []
			const record = entry as { resource?: unknown; uri?: unknown; path?: unknown; scheme?: unknown; authority?: unknown }
			const uri = record.resource ?? record.uri ?? record
			if (typeof uri === "string") return fileUri(uri) ?? []
			if (uri && typeof uri === "object") {
				const { scheme, authority, path } = uri as typeof record
				if (typeof scheme === "string" && /^(file|vscode-file|vscode-remote)$/.test(scheme) && typeof path === "string") {
					return [scheme + "://" + (typeof authority === "string" ? authority : "") + path.split("/").map((part, index) => index === 1 && /^[a-z]:$/i.test(part) ? part : encodeURIComponent(part)).join("/")]
				}
			}
			return []
		})
	} catch { /* Native URI lists are plain text. */ }
	return raw.split(/\r?\n/).filter(line => line.trim() && !line.startsWith("#")).map(fileUri).filter((uri): uri is string => !!uri)
}

export function collectDrop(data: DataTransfer): { files: File[]; uris: string[]; text: string; fileIntent: boolean } {
	const get = (type: string) => {
		try { return data.getData(type) || "" } catch { return "" }
	}
	const files = Array.from(data.files ?? [])
	if (!files.length) {
		for (const item of Array.from(data.items ?? [])) {
			if (item.kind === "file") {
				const file = item.getAsFile()
				if (file) files.push(file)
			}
		}
	}
	const structured = ["resourceurls", "codeeditors", "codefiles", "application/vnd.code.uri-list", "text/uri-list"]
	const uris = structured.flatMap(type => resourceUris(get(type)))
	const text = get("text/plain") || get("text")
	// Only reinterpret plain text when every nonempty line is an absolute path.
	// Ordinary prose and URLs remain ordinary text.
	if (!uris.length && !files.length && text) {
		const lines = text.split(/\r?\n/).filter(line => line.trim())
		const paths = lines.map(fileUri)
		if (paths.length && paths.every((uri): uri is string => !!uri)) uris.push(...paths)
	}
	const types = Array.from(data.types ?? []).map(type => type.toLowerCase())
	return { files, uris: [...new Set(uris)], text, fileIntent: files.length > 0 || uris.length > 0 || types.includes("files") || types.some(type => structured.includes(type)) }
}
