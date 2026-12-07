import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { MemoryRecord } from "./yacf-memory";

const FILE_LIMIT = 256 * 1024;
const TOTAL_LIMIT = 128 * 1024 * 1024;
const MAX_FILES = 20000;
const MAX_SNIPPETS = 24;
const INDEX_VERSION = 3;
const SOURCE = /\.(?:tsx?|jsx?|mjs|cjs|mts|cts|py|pyi|go|rs|cs|fs|fsx|java|kt|kts|c|h|cc|cpp|hpp|cxx|hh|swift|rb|php|lua|zig|sh|ps1|bat|sql|proto|graphql|vue|svelte|html|css|scss|md|rst|toml|ya?ml|json|xml|cmake|gradle|gd|glsl|hlsl|wgsl|shader|uss|uxml)$/i;
const EXCLUDED = /(?:^|\/)(?:node_modules|vendor|third_party|third-party|\.git|\.yacf|\.rimeforge|dist|build|out|coverage|target|bin|obj|\.next|\.venv|venv|__pycache__|generated|\.cache|Library|Temp|packages-lock|test-results)(?:\/|$)|(?:^|\/)(?:\.env(?:\..*)?|\.npmrc|\.pypirc|credentials[^/]*|secrets?[^/]*|id_(?:rsa|ed25519)|[^/]*\.lock|[^/]*\.min\.[^/]+|[^/]*\.generated\.[^/]+|[^/]*\.g\.cs|package-lock\.json|composer\.lock)$/i;
const SENSITIVE = /-----BEGIN [^-]*PRIVATE KEY-----|(?:gh[pousr]_[A-Za-z0-9]{30,}|sk-[A-Za-z0-9_-]{24,}|AKIA[A-Z0-9]{16})|(?:api[_-]?key|password|secret|access[_-]?token)\s*[:=]\s*["'][^"'\r\n]{12,}["']/i;
const digest = (text: string | Buffer) => createHash("sha256").update(text).digest("hex");

export interface SourceSnippet { start: number; end: number; text: string; symbol?: string }
export interface IndexedFile {
	version: number;
	path: string;
	hash: string;
	lines: number;
	symbols: { name: string; line: number; declaration: string; qualified?: string; id?: string }[];
	imports: string[];
	edges: string[];
	snippets: SourceSnippet[];
}
export interface GraphCoverage { version: number; candidates: number; indexed: number; reused: number; skipped: number; truncated: boolean; reasons: Record<string, number>; revision?: string; trackedAndUnignoredFiles?: number; scope?: string }
export const INDEX_LABEL = "@project-index";
export const isIndexedFile = (row: MemoryRecord) => row.source !== undefined;

function safeSource(root: string, relative: string): Buffer | undefined {
	const file = path.resolve(root, relative);
	if (!file.startsWith(root + path.sep)) return;
	try {
		const stat = fs.lstatSync(file);
		if (!stat.isFile() || stat.isSymbolicLink() || stat.size > FILE_LIMIT) return;
		if (fs.realpathSync(file) !== file) return;
		const buffer = fs.readFileSync(file);
		if (buffer.length > FILE_LIMIT || buffer.includes(0)) return;
		return buffer;
	} catch { return; }
}
function normalize(file: string) { return file.replace(/\\/g, "/"); }
function eligible(file: string) {
	return !EXCLUDED.test(file) && (SOURCE.test(file) || /(?:^|\/)(?:Dockerfile|Makefile|CMakeLists\.txt|README|LICENSE)$/i.test(file));
}
function extract(file: string, text: string, hash: string): IndexedFile {
	const lines = text.split(/\r?\n/);
	const symbols: IndexedFile["symbols"] = [];
	const imports = new Set<string>();
	let owner = path.posix.basename(file).replace(/\.[^.]+$/, "");
	const snippets: SourceSnippet[] = [];
	const declarations = /^\s*(?:(?:export|default|public|private|protected|internal|static|abstract|async|declare|final|sealed|partial|pub|unsafe|virtual|override|inline|extern|constexpr|readonly)\s+)*(?:class|interface|struct|enum|trait|type|namespace|module|function|def|fn|func|record|const|let|var)\s+(?:\([^)]*\)\s*)?([A-Za-z_$][\w$]*)/;
	const method = /^\s*(?:(?:public|private|protected|internal|static|async|virtual|override|readonly|final|inline|export)\s+)*(?:[\w<>,.\[\]?*&]+\s+)?([A-Za-z_$][\w$]*)\s*\([^;]*\)\s*(?::\s*[^=]+)?(?:\{|=>|:)\s*$/;
	const addSnippet = (i: number, symbol?: string) => {
		if (snippets.length >= MAX_SNIPPETS || snippets.some(s => i + 1 >= s.start && i + 1 <= s.end)) return;
		const start = Math.max(0, i - 1), end = Math.min(lines.length, i + 7);
		const snippet = lines.slice(start, end).map(line => line.slice(0, 220)).join("\n");
		if (!SENSITIVE.test(snippet)) snippets.push({ start: start + 1, end, text: snippet, symbol });
	};
	const importPatterns = [
		/\b(?:from\s+|require\s*\(\s*|import\s*\(\s*|import\s+)["']([^"']+)["']/g,
		/^\s*#\s*include\s*["<]([^">]+)[">]/g,
		/^\s*(?:from|import)\s+([.\w]+)(?:\s+import|\s|$)/g,
		/^\s*(?:using|use|package)\s+([\w.:]+)\s*;/g,
	];
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i]!;
		for (const pattern of importPatterns) for (const match of line.matchAll(pattern)) if (match[1] && imports.size < 96) imports.add(match[1]);
		const type = /^\s*(?:(?:export|public|private|protected|internal|static|abstract|sealed|partial|readonly|unsafe)\s+)*(?:class|struct|interface|trait|record)\s+([A-Za-z_$][\w$]*)/.exec(line);
		if (type) owner = type[1]!;
		// C# and other Allman-style languages put the opening brace on the
		// following line. Normalize generic spacing only for the heuristic.
		const candidate = line.replace(/<[^<>]*>/g, value => value.replace(/\s+/g, ""));
		const next = lines[i + 1]?.trim();
		const name = (declarations.exec(line) || method.exec(candidate) ||
			(next === "{" ? method.exec(candidate + " {") : null))?.[1];
		if (name && !/^(?:if|else|for|while|switch|catch|return|match|with|try|await|throw|new)$/.test(name) && symbols.length < 160) {
			const declaration = line.trim().slice(0, 180);
			const qualified = owner === name ? name : owner + "." + name;
			symbols.push({ name, line: i + 1, declaration, qualified, id: digest(file + ":" + qualified + ":" + declaration + ":" + (i + 1)) });
			addSnippet(i, name);
		}
	}
	// Include implementation samples in files without recognizable declarations.
	if (snippets.length === 0) {
		const nonblank = lines.findIndex(line => line.trim().length > 0);
		if (nonblank >= 0) addSnippet(nonblank);
	}
	for (let i = 0; i < lines.length && snippets.length < MAX_SNIPPETS; i += Math.max(12, Math.ceil(lines.length / 6))) {
		if (lines[i]?.trim()) addSnippet(i);
	}
	return { version: INDEX_VERSION, path: file, hash, lines: lines.length, symbols, imports: [...imports].sort(), edges: [], snippets };
}
function resolveEdges(file: IndexedFile, available: Set<string>, aliases: Map<string, string[]>): string[] {
	const edges = new Set<string>();
	for (const item of file.imports) {
		const base = item.startsWith(".") ? path.posix.normalize(path.posix.join(path.posix.dirname(file.path), item)) : item;
		const candidates = [base, base.replace(/\.(?:mjs|cjs|js)$/, ""), ...[".ts", ".tsx", ".js", ".jsx", ".py", ".go", ".rs", ".cs", ".h", ".hpp"].map(ext => base.replace(/\.(?:mjs|cjs|js)$/, "") + ext), ...["index.ts", "index.tsx", "index.js", "__init__.py", "mod.rs"].map(name => base + "/" + name)];
		const exact = candidates.find(name => available.has(name));
		if (exact && exact !== file.path) { edges.add(exact); continue; }
		// Best effort: only resolve non-relative imports with a unique matching suffix.
		if (!item.startsWith(".")) {
			const key = item.replace(/^@[^/]+\//, "").replace(/::|\./g, "/");
			const matches = aliases.get(key) || aliases.get(item);
			if (matches?.length === 1 && matches[0] !== file.path) edges.add(matches[0]!);
		}
	}
	return [...edges].sort();
}
export function buildProjectIndex(root: string, previous: readonly MemoryRecord[]): { rows: MemoryRecord[]; coverage: GraphCoverage } {
	const allNames = [...new Set(execFileSync("git", ["-C", root, "ls-files", "-z", "--cached", "--others", "--exclude-standard"], { encoding: "utf8", timeout: 30000, maxBuffer: 16 * 1024 * 1024, windowsHide: true }).split("\0").filter(Boolean).map(normalize))].sort();
	const names = allNames.filter(eligible);
	const old = new Map(previous.flatMap(row => row.source ? [[row.source.path, row.source] as const] : []));
	const coverage: GraphCoverage = { version: INDEX_VERSION, candidates: names.length, indexed: 0, reused: 0, skipped: 0, truncated: false, reasons: {}, trackedAndUnignoredFiles: allNames.length, scope: "Git tracked and unignored files, filtered to supported source/document extensions and exclusions" };
	try { coverage.revision = execFileSync("git", ["-C", root, "rev-parse", "HEAD"], { encoding: "utf8", timeout: 5000, windowsHide: true, stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { /* unborn branch */ }
	const skip = (reason: string, count = 1) => { coverage.skipped += count; coverage.reasons[reason] = (coverage.reasons[reason] || 0) + count; };
	const files: IndexedFile[] = [];
	let bytes = 0;
	for (let i = 0; i < names.length; i++) {
		if (i >= MAX_FILES || bytes >= TOTAL_LIMIT) { coverage.truncated = true; skip("index budget", names.length - i); break; }
		const name = names[i]!;
		const buffer = safeSource(root, name);
		if (!buffer) { skip("unreadable, binary, oversized or symlink"); continue; }
		bytes += buffer.length;
		const text = buffer.toString("utf8");
		if (text.includes("\uFFFD") || SENSITIVE.test(text)) { skip("encoding or possible secret"); continue; }
		const hash = digest(buffer);
		const cached = old.get(name);
		if (cached?.hash === hash && cached.version === INDEX_VERSION) { files.push({ ...cached, edges: [] }); coverage.reused++; }
		else files.push(extract(name, text, hash));
	}
	coverage.indexed = files.length;
	const available = new Set(files.map(file => file.path));
	const aliases = new Map<string, string[]>();
	for (const file of files) {
		const stem = file.path.replace(/\.[^/.]+$/, "");
		const parts = stem.split("/");
		for (let i = 0; i < parts.length; i++) {
			const key = parts.slice(i).join("/");
			const hits = aliases.get(key) || [];
			if (hits.length < 2) hits.push(file.path);
			aliases.set(key, hits);
		}
	}
	const rows: MemoryRecord[] = files.map(file => {
		file.edges = resolveEdges(file, available, aliases);
		const summary = [
			"File: " + file.path,
			"Declarations: " + file.symbols.map(s => s.name + ":" + s.line).join(", "),
			"Imports: " + file.imports.join(", "),
			"Resolved dependencies: " + file.edges.join(", "),
			...file.snippets.slice(0, 4).map(s => "Lines " + s.start + "-" + s.end + ":\n" + s.text),
		].join("\n");
		return { id: digest("file:" + file.path + ":" + file.hash), kind: "graph", label: "file:" + file.path, text: summary, at: 0, source: file };
	});
	rows.unshift({ id: digest(INDEX_LABEL + JSON.stringify(coverage)), kind: "graph", label: INDEX_LABEL, text: JSON.stringify({ ...coverage, reused: undefined }), at: 0 });
	// Keep persisted metadata deterministic; reused is per execution only.
	rows[0]!.id = digest(rows[0]!.text);
	return { rows, coverage };
}
const QUERY_STOP = /^(the|and|for|with|how|what|where|from|this|that|does|file|files|code|function|please|need|want|make|implement|add|fix|change|update|project|repo|repository|should|would|could|there|into|have|using|use|not|but|can|then|you|our|are|new|all|only|also|must|test|tests)$/;
export function graphQueryTerms(query: string): string[] {
	const raw = query.slice(0, 8000);
	const split = raw.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z])([A-Z][a-z])/g, "$1 $2");
	const words = (raw + " " + split).toLowerCase().split(/[^a-z0-9_$./-]+/);
	return [...new Set(words.filter(t => t.length > 1 && !QUERY_STOP.test(t)))].slice(0, 40);
}
function terms(query: string) { return graphQueryTerms(query); }
export function locateInGraph(root: string | undefined, rows: readonly MemoryRecord[], query: string, limit = 6) {
	const normalized = query.trim().replace(/<[^<>]*>/g, "").replace(/::/g, ".").toLowerCase();
	const tokens = [...new Set([...terms(query), ...terms(normalized.replace(/\./g, " "))])].slice(0, 40);
	if (!tokens.length) return { matches: [], note: "Provide a file path, symbol or feature keyword." };
	const indexed = rows.flatMap(row => row.source ? [row.source] : []);
	const summaries = new Map(rows.filter(row => !row.source && row.label.startsWith("summary:")).map(row => [row.label.slice("summary:".length), row.text]));
	const ranked = indexed.map(file => {
		const p = file.path.toLowerCase();
		const names = file.symbols.map(s => s.name.toLowerCase());
		const exactQualified = file.symbols.some(s => s.qualified?.toLowerCase() === normalized || s.id === normalized);
		const hits = file.snippets.map(s => ({ s, score: tokens.reduce((n, t) => n + (s.symbol?.toLowerCase() === t ? 8 : 0) + (s.text.toLowerCase().includes(t) ? 2 : 0), 0) }));
		const semantic = (summaries.get(file.path) ?? "").toLowerCase();
		const score = (exactQualified ? 200 : 0) + tokens.reduce((n, t) => n + (p === t || p === t.replace(/^file:/, "") ? 60 : p.includes(t) ? 12 : 0) + (names.includes(t) ? 30 : names.some(name => name.includes(t)) ? 6 : 0) + (file.imports.some(name => name.toLowerCase().includes(t)) ? 2 : 0) + (semantic.includes(t) ? 8 : 0), 0) + Math.max(0, ...hits.map(h => h.score));
		return { file, score, hits };
	}).filter(x => x.score > 0).sort((a, b) => b.score - a.score || a.file.path.localeCompare(b.file.path));
	const semanticNote = (filePath: string) => {
		const note = summaries.get(filePath);
		return note ? [note.slice(0, 600)] : [];
	};
	const matches = ranked.slice(0, Math.min(8, Math.max(1, limit))).map(({ file, score, hits }) => {
		const relevant = hits.sort((a, b) => b.score - a.score || a.s.start - b.s.start).slice(0, 2).map(({s}) => ({ ...s, text: s.text.slice(0, 900) }));
		const live = root ? safeSource(root, file.path) : undefined;
		const stale = !live || digest(live) !== file.hash;
		return { path: file.path, score, stale, lines: file.lines, symbols: file.symbols.filter(s => s.id === normalized || s.qualified?.toLowerCase() === normalized || tokens.some(t => s.name.toLowerCase().includes(t))).sort((a,b) => Number(b.qualified?.toLowerCase() === normalized || b.id === normalized) - Number(a.qualified?.toLowerCase() === normalized || a.id === normalized)).slice(0, 12), dependencies: file.edges.slice(0, 10), usedBy: indexed.filter(x => x.edges.includes(file.path)).map(x => x.path).slice(0, 10), snippets: stale ? [] : relevant, notes: semanticNote(file.path) };
	});
	const exact = indexed.flatMap(file => file.symbols.filter(s => s.name.toLowerCase() === normalized || s.qualified?.toLowerCase() === normalized || s.id === normalized).map(s => ({ path: file.path, ...s })));
	const ambiguity = exact.length > 1 ? { count: exact.length, candidates: exact.slice(0, 12), note: "Ambiguous symbol. Supply qualified name, path or symbol ID; do not assume the first result." } : undefined;
	return { matches, ambiguity, totalMatches: ranked.length, indexedFiles: indexed.length, note: indexed.length ? "Dependency edges represent static file imports, not verified function callers. Type-qualified declarations are heuristic; ambiguous or stale matches require a targeted source read. Verify live code before edits." : "No file index exists. Run index_project first." };
}


/** Live, bounded source retrieval: never forward an entire large file to the model.
 * An indexed path is required; stale or changed code is read from disk and marked.
 */
export function readGraphSource(root: string, rows: readonly MemoryRecord[], filePath: string, startLine: number, maxLines = 80) {
	const normalized = normalize(filePath);
	const indexed = rows.find(row => row.source?.path === normalized)?.source;
	if (!indexed) throw new Error("Path is not indexed. Locate the relevant file first or use a normal targeted read.");
	const buffer = safeSource(root, indexed.path);
	if (!buffer) throw new Error("Indexed source is unavailable or outside the supported file budget.");
	const content = buffer.toString("utf8");
	if (content.includes("\uFFFD") || SENSITIVE.test(content)) throw new Error("Source is not eligible for graph retrieval.");
	const lines = content.split(/\r?\n/);
	const start = Math.max(1, Math.floor(startLine));
	const count = Math.min(120, Math.max(1, Math.floor(maxLines)));
	if (start > lines.length) throw new Error("Requested line is outside the live source.");
	const selected: string[] = [];
	let chars = 0;
	for (let i = start - 1; i < Math.min(lines.length, start - 1 + count); i++) {
		const line = lines[i]!;
		if (line.length > 12000 || chars + line.length + 1 > 12000) break;
		selected.push(line);
		chars += line.length + 1;
	}
	if (!selected.length) throw new Error("Requested line exceeds the bounded source budget. Use a targeted source tool.");
	const end = start + selected.length - 1;
	return { path: indexed.path, start, end, totalLines: lines.length, next: end < lines.length ? end + 1 : null,
		stale: digest(buffer) !== indexed.hash, text: selected.join("\n") };
}

/** A small task-specific packet assembled locally before the first inference.
 * Never inject the whole repository or unbounded index records.
 */
export function buildGraphTaskContext(root: string | undefined, rows: readonly MemoryRecord[], query: string, maxChars = 4800): string | undefined {
	const result = locateInGraph(root, rows, query, 5);
	if (!result.matches.length) return undefined;
	const entries: unknown[] = [];
	for (const hit of result.matches) {
		const entry = { path: hit.path, stale: hit.stale, lines: hit.lines,
			symbols: hit.symbols.slice(0, 6).map(s => ({ name: s.qualified ?? s.name, line: s.line, id: s.id })),
			dependencies: hit.dependencies.slice(0, 4), usedBy: hit.usedBy.slice(0, 4),
			notes: hit.stale ? [] : hit.notes,
			snippets: hit.snippets.slice(0, 1).map(s => ({ start: s.start, end: s.end, text: s.text.slice(0, 700) })) };
		if (JSON.stringify([...entries, entry]).length > maxChars) continue;
		entries.push(entry);
	}
	if (!entries.length) return undefined;
	return JSON.stringify(entries);
}
