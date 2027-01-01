// DeepSeek Harness-inspired semantic navigation, backed by the installed VS Code
// language providers. No subprocesses, generated code execution or external reads.
import { createTool, type AgentTool } from "@rimeforge/shared"
import fs from "node:fs/promises"
import path from "node:path"
import type * as VSCode from "vscode"

const MAX_RESULTS = 60
const MAX_TEXT = 12000
const OPERATIONS = ["definition", "references", "implementation", "hover"] as const
type Operation = typeof OPERATIONS[number]
type Query = { operation: Operation; file: string; line: number; column: number }
type LocationRow = { file: string; line: number; column: number }
const COMMANDS: Record<Operation, string> = {
	definition: "vscode.executeDefinitionProvider",
	references: "vscode.executeReferenceProvider",
	implementation: "vscode.executeImplementationProvider",
	hover: "vscode.executeHoverProvider",
}

export function isWithinRoot(root: string, target: string): boolean {
	const rel = path.relative(root, target)
	return rel !== ".." && !rel.startsWith(".." + path.sep) && !path.isAbsolute(rel)
}
async function safeFile(root: string, file: string): Promise<string> {
	if (typeof file !== "string" || !file || file.length > 4096) throw new Error("Invalid file path")
	const candidate = path.resolve(root, file)
	if (!isWithinRoot(root, candidate)) throw new Error("Path is outside this session's workspace")
	const canonical = await fs.realpath(candidate)
	if (!isWithinRoot(root, canonical) || !(await fs.stat(canonical)).isFile()) throw new Error("Not a regular workspace file")
	return canonical
}
function validateQuery(q: Query) {
	if (!q || !OPERATIONS.includes(q.operation) ||
		!Number.isSafeInteger(q.line) || q.line < 1 || !Number.isSafeInteger(q.column) || q.column < 1) {
		throw new Error("Invalid query; use one-based line and column positions")
	}
}
function cancelled(signal?: AbortSignal) {
	if (signal?.aborted) throw new Error("Operation aborted")
}
async function locationRow(root: string, location: VSCode.Location | VSCode.LocationLink): Promise<LocationRow | undefined> {
	const uri = "targetUri" in location ? location.targetUri : location.uri
	const range = ("targetSelectionRange" in location ? location.targetSelectionRange : (location as VSCode.Location).range)!
	if (uri.scheme !== "file") return undefined
	try {
		const file = await safeFile(root, uri.fsPath)
		return { file: path.relative(root, file), line: range.start.line + 1, column: range.start.character + 1 }
	} catch { return undefined }
}

export function createNavigationTools(cwd: string): AgentTool[] {
	return [
		createTool<{ queries: Query[] }, unknown>({
			name: "lsp",
			description: "Use installed VS Code language providers for precise definitions, references, implementations or hover documentation. Batch up to 8 independent queries; use one-based line and UTF-16 column positions. Results outside the current workspace are omitted. If a language provider is unavailable, fall back to search_codebase.",
			inputSchema: {
				type: "object", required: ["queries"], additionalProperties: false,
				properties: { queries: { type: "array", minItems: 1, maxItems: 8, items: {
					type: "object", required: ["operation", "file", "line", "column"], additionalProperties: false,
					properties: { operation: { type: "string", enum: [...OPERATIONS] }, file: { type: "string" }, line: { type: "integer", minimum: 1 }, column: { type: "integer", minimum: 1 } },
				} } },
			},
			timeoutMs: 30000,
			retryable: false,
			execute: async (input, context) => {
				const vscode = await import("vscode")
				if (!vscode.workspace.isTrusted) throw new Error("Workspace is not trusted")
				const root = await fs.realpath(cwd)
				if (!Array.isArray(input?.queries) || input.queries.length < 1 || input.queries.length > 8) throw new Error("Provide 1–8 queries")
				const results: unknown[] = []
				for (const q of input.queries) {
					cancelled(context.signal)
					try {
						validateQuery(q)
						const file = await safeFile(root, q.file)
						const uri = vscode.Uri.file(file)
						const doc = await vscode.workspace.openTextDocument(uri)
						const position = new vscode.Position(q.line - 1, q.column - 1)
						if (!doc.validatePosition(position).isEqual(position)) throw new Error("Position is outside the file")
						if (q.operation === "hover") {
							const items = await vscode.commands.executeCommand<VSCode.Hover[]>(COMMANDS.hover, uri, position) ?? []
							const text = items.slice(0, 10).flatMap(item => item.contents.map(c => typeof c === "string" ? c : c.value)).join("\n").slice(0, MAX_TEXT)
							results.push({ query: q, status: text ? "ok" : "no_result_or_provider", text })
						} else {
							const locations = await vscode.commands.executeCommand<(VSCode.Location | VSCode.LocationLink)[]>(COMMANDS[q.operation], uri, position) ?? []
							const rows = (await Promise.all(locations.slice(0, MAX_RESULTS).map(item => locationRow(root, item)))).filter(Boolean)
							results.push({ query: q, status: rows.length ? "ok" : "no_workspace_result_or_provider", locations: rows, truncated: locations.length > MAX_RESULTS })
						}
					} catch (error) {
						results.push({ query: q, status: "error", error: String(error).slice(0, 300) })
					}
				}
				cancelled(context.signal)
				return results
			},
		}) as unknown as AgentTool,
		createTool<{ pattern: string }, unknown>({
			name: "glob",
			description: "Find workspace files matching a relative glob pattern (for example **/*.ts). Excludes Git internals and node_modules. Returns up to 60 paths; narrow the pattern if truncated.",
			inputSchema: { type: "object", required: ["pattern"], additionalProperties: false, properties: { pattern: { type: "string", minLength: 1, maxLength: 300 } } },
			timeoutMs: 15000,
			retryable: false,
			execute: async (input, context) => {
				const vscode = await import("vscode")
				if (!vscode.workspace.isTrusted) throw new Error("Workspace is not trusted")
				const pattern = input?.pattern
				if (typeof pattern !== "string" || !pattern || pattern.length > 300 || path.isAbsolute(pattern) || pattern.includes("..") || pattern.includes("\\") || pattern.includes(":")) throw new Error("Use a relative workspace glob")
				const root = await fs.realpath(cwd)
				cancelled(context.signal)
				const source = new vscode.CancellationTokenSource()
				const stop = () => source.cancel()
				context.signal?.addEventListener("abort", stop, { once: true })
				if (context.signal?.aborted) source.cancel()
				try {
					const found = await vscode.workspace.findFiles(new vscode.RelativePattern(root, pattern), "**/{.git,node_modules}/**", MAX_RESULTS + 1, source.token)
					cancelled(context.signal)
					const files: string[] = []
					for (const uri of found.slice(0, MAX_RESULTS)) {
						if (uri.scheme !== "file") continue
						try { files.push(path.relative(root, await safeFile(root, uri.fsPath))) } catch { /* Ignore external links. */ }
					}
					return { files, truncated: found.length > MAX_RESULTS }
				} finally {
					context.signal?.removeEventListener("abort", stop)
					source.dispose()
				}
			},
		}) as unknown as AgentTool,
		createTool<{ file?: string }, unknown>({
			name: "code_diagnostics",
			description: "Read current VS Code language diagnostics (errors and warnings) for a workspace file or the current session workspace. A clean result is not proof of a successful build or tests.",
			inputSchema: { type: "object", additionalProperties: false, properties: { file: { type: "string" } } },
			timeoutMs: 10000,
			retryable: false,
			execute: async (input, context) => {
				const vscode = await import("vscode")
				if (!vscode.workspace.isTrusted) throw new Error("Workspace is not trusted")
				const root = await fs.realpath(cwd)
				const selected = input?.file ? await safeFile(root, input.file) : undefined
				const rows: unknown[] = []
				for (const [uri, diagnostics] of vscode.languages.getDiagnostics()) {
					cancelled(context.signal)
					if (uri.scheme !== "file" || !isWithinRoot(root, uri.fsPath)) continue
					if (selected && path.relative(selected, uri.fsPath) !== "") continue
					let file: string
					try { file = path.relative(root, await safeFile(root, uri.fsPath)) } catch { continue }
					for (const d of diagnostics) {
						if (d.severity > vscode.DiagnosticSeverity.Warning) continue
						if (rows.length >= MAX_RESULTS) return { diagnostics: rows, truncated: true }
						rows.push({ file, line: d.range.start.line + 1, column: d.range.start.character + 1, severity: d.severity === vscode.DiagnosticSeverity.Error ? "error" : "warning", message: d.message.slice(0, 500), source: d.source })
					}
				}
				return { diagnostics: rows, truncated: false, note: "Only diagnostics reported by active language providers; run relevant validation separately." }
			},
		}) as unknown as AgentTool,
	]
}
