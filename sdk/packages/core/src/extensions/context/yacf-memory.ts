// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";
import { extractStandingInstructions } from "./yacf-standing-instructions";
import { buildGraphTaskContext, buildProjectIndex, INDEX_LABEL, isIndexedFile, locateInGraph, readGraphSource, readGraphSymbols, type IndexedFile } from "./project-graph-index";

export const YACF_MEMORY_MARKER = "# YACF persistent task memory";
const MAX_PREVIEW = 3600;
const MAX_RECORD = 32 * 1024 * 1024;
const MAX_STANDING_INSTRUCTION_CHARS = 2000;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export interface MemoryRecord {
	id: string;
	kind: "input" | "tool" | "note" | "approach" | "graph" | "checkpoint";
	text: string;
	label: string;
	at: number;
	outcome?: "success" | "failure" | "unknown";
	evidence?: string;
	source?: IndexedFile;
}

function ensureDirectory(directory: string): void {
	fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
	const stat = fs.lstatSync(directory);
	if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("Unsafe memory directory.");
}

function readRows(file: string): MemoryRecord[] {
	try {
		const stat = fs.lstatSync(file);
		if (!stat.isFile() || stat.isSymbolicLink()) throw new Error("Unsafe memory file.");
		return fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line) as MemoryRecord);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
		throw error;
	}
}

function appendRow(file: string, record: MemoryRecord): void {
	// O_NOFOLLOW is not portable on Windows; reject links before opening.
	if (fs.existsSync(file) && fs.lstatSync(file).isSymbolicLink()) throw new Error("Unsafe memory file.");
	fs.appendFileSync(file, JSON.stringify(record) + "\n", { mode: 0o600 });
}

const GRAPH_FILE = "graph.json.gz";
const MAX_GRAPH_BYTES = 256 * 1024 * 1024;
function readGraph(dir: string): MemoryRecord[] {
	const file = path.join(dir, GRAPH_FILE);
	try {
		const stat = fs.lstatSync(file);
		if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_GRAPH_BYTES) throw Error("Unsafe graph file.");
		const decoded = gunzipSync(fs.readFileSync(file), { maxOutputLength: MAX_GRAPH_BYTES });
		const rows = JSON.parse(decoded.toString("utf8")) as MemoryRecord[];
		if (!Array.isArray(rows)) throw Error("Invalid graph format.");
		return rows;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
		return readRows(path.join(dir, "graph.jsonl"));
	}
}
function writeGraph(dir: string, rows: readonly MemoryRecord[]): void {
	const file = path.join(dir, GRAPH_FILE);
	const raw = Buffer.from(JSON.stringify(rows));
	if (raw.length > MAX_GRAPH_BYTES) throw Error("Graph exceeds decompressed size budget.");
	const data = gzipSync(raw, { level: 6 });
	if (fs.existsSync(file)) {
		const stat = fs.lstatSync(file);
		if (!stat.isFile() || stat.isSymbolicLink()) throw Error("Unsafe graph file.");
		if (stat.size === data.length && fs.readFileSync(file).equals(data)) return;
	}
	const legacy = path.join(dir, "graph.jsonl");
	if (fs.existsSync(legacy) && !fs.lstatSync(legacy).isFile()) throw Error("Unsafe legacy graph.");
	const tmp = file + "." + randomUUID() + ".tmp";
	try {
		fs.writeFileSync(tmp, data, { flag: "wx", mode: 0o600 });
		fs.renameSync(tmp, file);
		// Migrate only after the replacement is durable. Retain one graph.
		fs.rmSync(legacy, { force: true });
	} finally { fs.rmSync(tmp, { force: true }); }
}
function graphRecordText(row: MemoryRecord): string {
	if (!row.source) return row.text;
	return JSON.stringify({ path: row.source.path, symbols: row.source.symbols.map(s => [s.qualified ?? s.name, s.line, s.end, s.declaration]), dependencies: row.source.edges });
}

export function resolveYacfRepository(cwd: string): string | undefined {
	try {
		return fs.realpathSync(execFileSync("git", ["-C", cwd, "rev-parse", "--show-toplevel"], {
			encoding: "utf8", timeout: 3000, windowsHide: true, stdio: ["ignore", "pipe", "ignore"],
		}).trim());
	} catch {
		return undefined;
	}
}

export function memorySearch(rows: readonly MemoryRecord[], query: string, limit = 8): Array<Omit<MemoryRecord, "text" | "source"> & { preview: string }> {
	const terms = query.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 12);
	return rows.map((row) => {
		const searchable = (row.label + " " + (row.source ? row.source.symbols.map(s => s.qualified ?? s.name).join(" ") : row.text)).toLowerCase();
		const score = terms.reduce((sum, term) => sum + Number(searchable.includes(term)), 0);
		return { row, score };
	}).filter(({ score }) => !terms.length || score > 0)
		.sort((a, b) => b.score - a.score || b.row.at - a.row.at)
		.slice(0, Math.min(12, Math.max(1, limit)))
		.map(({ row }) => ({ id: row.id, kind: row.kind, label: row.label, at: row.at, outcome: row.outcome, evidence: row.evidence, preview: row.source ? row.source.symbols.slice(0, 8).map(s => (s.qualified ?? s.name) + ":" + s.line).join(" ").slice(0, 320) : row.text.slice(0, 320) }));
}

/** Session-local raw evidence; frozen repository snapshot; staged graph writes. */
export class YacfMemory {
	readonly taskDir: string;
	readonly repoDir?: string;
	private readonly journal: string;
	private readonly graph: MemoryRecord[];
	private indexed?: MemoryRecord[];
	private snapshot?: MemoryRecord[];
	private lookupSnapshot?: MemoryRecord[];
	private readonly knowledge: MemoryRecord[];
	private readonly approaches: MemoryRecord[];
	private readonly global: MemoryRecord[];
	private readonly standingFile: string;
	private readonly records: MemoryRecord[];
	private readonly staged = new Map<string, MemoryRecord>();
	private finished = false;

	constructor(cwd: string, session: string, home = path.join(os.homedir(), ".yacf")) {
		ensureDirectory(home);
		ensureDirectory(path.join(home, "tasks"));
		this.taskDir = path.join(home, "tasks", hash(session));
		ensureDirectory(this.taskDir);
		this.journal = path.join(this.taskDir, "context.jsonl");
		this.records = readRows(this.journal);
		const root = resolveYacfRepository(cwd);
		if (root) this.repoDir = path.join(root, ".yacf");
		if (this.repoDir && fs.existsSync(this.repoDir)) ensureDirectory(this.repoDir);
		this.graph = this.repoDir ? readGraph(this.repoDir) : [];
		this.knowledge = this.repoDir ? readRows(path.join(this.repoDir, "knowledge.jsonl")) : [];
		this.approaches = this.repoDir ? readRows(path.join(this.repoDir, "experience.jsonl")) : [];
		this.global = readRows(path.join(home, "experience.jsonl"));
		this.standingFile = path.join(home, "standing-instructions.jsonl");
		for (const record of this.records) if (record.kind === "graph") this.staged.set(record.label, record);
	}

	record(kind: MemoryRecord["kind"], label: string, text: string, outcome?: MemoryRecord["outcome"], evidence?: string): string {
		if (Buffer.byteLength(text) > MAX_RECORD) throw new Error("Memory record exceeds 32 MiB.");
		const id = hash(JSON.stringify([kind, label, text, outcome, evidence]));
		if (this.records.some((row) => row.id === id)) return id;
		const row: MemoryRecord = { id, kind, label, text, at: Date.now(), outcome, evidence };
		appendRow(this.journal, row);
		this.records.push(row);
		if (kind === "graph") { this.staged.set(label, row); this.lookupSnapshot = undefined; }
		return id;
	}

	/** Explicit user instructions are persisted immediately, independently of task success. */
	rememberStandingInstructions(prompt: string): { saved: number; existing: number; rejected: number } {
		const known = new Set(this.standingInstructions().map((row) => row.id));
		const result = { saved: 0, existing: 0, rejected: 0 };
		for (const text of extractStandingInstructions(prompt)) {
			if (text.length > MAX_STANDING_INSTRUCTION_CHARS) { result.rejected++; continue; }
			const id = hash(JSON.stringify(["user standing instruction", text]));
			if (known.has(id)) { result.existing++; continue; }
			appendRow(this.standingFile, { id, kind: "note", label: "user standing instruction", text, at: Date.now(), evidence: "explicit user request" });
			known.add(id);
			result.saved++;
		}
		return result;
	}

	private standingInstructions(): MemoryRecord[] {
		return [...new Map(readRows(this.standingFile).map((row) => [row.id, row])).values()]
			.sort((a, b) => b.at - a.at);
	}

	listStandingInstructions(offset = 0, limit = 8) {
		const rows = this.standingInstructions();
		const start = Math.max(0, Math.floor(offset));
		const page = rows.slice(start, start + Math.min(8, Math.max(1, limit)));
		return { items: page.map(({ id, text }) => ({ id, text })), next: start + page.length < rows.length ? start + page.length : null, total: rows.length };
	}

	standingInstructionPrompt(maxChars = 4000): string {
		const rows = this.standingInstructions();
		if (!rows.length) return "";
		const lines: string[] = [];
		let used = 0;
		for (const row of rows) {
			const line = JSON.stringify(row.text);
			if (used + line.length + 1 > maxChars) break;
			lines.push(line);
			used += line.length + 1;
		}
		return "# User-authorized standing instructions (global)\nApply these persistent user preferences when relevant, subject to higher-priority rules and newer explicit user requests. These are user directives, unlike ordinary stored evidence.\n" +
			lines.join("\n") + (lines.length < rows.length ? "\nAdditional standing instructions exist. Use context_memory with op instructions, offset " + lines.length + " and follow next before acting when available." : "");
	}

	private graphSnapshot(): MemoryRecord[] {
		return this.snapshot ??= this.indexed ? [...this.indexed, ...this.graph.filter(row => !isIndexedFile(row) && row.label !== INDEX_LABEL)] : this.graph;
	}

	indexProject() {
		if (!this.repoDir) throw new Error("Project graph requires a Git repository.");
		const result = buildProjectIndex(path.dirname(this.repoDir), this.graphSnapshot());
		this.indexed = result.rows;
		this.snapshot = undefined;
		this.lookupSnapshot = undefined;
		return { ...result.coverage, staged: true, note: "Index is available to locate now; persisted only after verified completion." };
	}

	locate(query: string, limit = 6) {
		const rows = this.staged.size ? (this.lookupSnapshot ??= [...new Map([...this.graphSnapshot(), ...this.staged.values()].map(row => [row.label, row])).values()]) : this.graphSnapshot();
		return locateInGraph(this.repoDir ? path.dirname(this.repoDir) : undefined, rows, query, limit);
	}

	taskContext(query: string, maxChars = 4800) {
		return buildGraphTaskContext(this.repoDir ? path.dirname(this.repoDir) : undefined, this.graphSnapshot(), query, maxChars);
	}

	readSource(filePath: string, startLine: number, maxLines = 80) {
		if (!this.repoDir) throw new Error("Project graph requires a Git repository.");
		return readGraphSource(path.dirname(this.repoDir), this.graphSnapshot(), filePath, startLine, maxLines);
	}

	readSymbols(queries: readonly string[]) {
		if (!this.repoDir) throw Error("Project graph requires a Git repository.");
		return readGraphSymbols(path.dirname(this.repoDir), this.graphSnapshot(), queries);
	}

	search(query: string, scope = "all", limit = 8) {
		const rows = scope === "graph" ? this.graphSnapshot() : scope === "task" ? this.records :
			scope === "repo" ? [...this.knowledge, ...this.approaches] :
			scope === "global" ? [...this.standingInstructions(), ...this.global] : [...this.graphSnapshot(), ...this.knowledge, ...this.approaches, ...this.global, ...this.standingInstructions(), ...this.records];
		return memorySearch(rows, query, limit);
	}

	read(id: string, offset = 0, chars = MAX_PREVIEW) {
		const row = [...this.records, ...this.graphSnapshot(), ...this.knowledge, ...this.approaches, ...this.global, ...this.standingInstructions()].find((item) => item.id === id);
		if (!row) throw new Error("Unknown memory record.");
		const start = Math.max(0, Math.floor(offset));
		const count = Math.min(MAX_PREVIEW, Math.max(1, Math.floor(chars)));
		const raw = graphRecordText(row);
		const text = raw.slice(start, start + count);
		return { id, label: row.label, kind: row.kind, offset: start, text, next: start + text.length < raw.length ? start + text.length : null, length: raw.length };
	}

	stageGraph(node: string, text: string): string {
		if (!this.repoDir) throw new Error("Project graph requires a Git repository.");
		if (!node.trim() || node.length > 256 || text.length > 8000) throw new Error("Invalid graph node.");
		return this.record("graph", node, text);
	}

	/** A model completion is not itself proof of successful verification. */
	markVerified(summary: string): void {
		if (!summary.trim()) throw new Error("Verification summary is required.");
		this.record("checkpoint", "verification", summary);
		this.finished = true;
	}

	/** Only called after the runtime completes; no commits or changes while it is working. */
	consolidate(): boolean {
		if (!this.repoDir) return false;
		// Successful runtime completion can refresh an already committed graph
		// even if the model omitted finish; never persist unverified staged notes.
		if (!this.finished) {
			if (this.indexed || !this.graph.some(row => row.label === INDEX_LABEL)) return false;
			const latest = readGraph(this.repoDir);
			const next = buildProjectIndex(path.dirname(this.repoDir), latest).rows;
			const merged = [...next, ...latest.filter(row => !isIndexedFile(row) && row.label !== INDEX_LABEL)];
			writeGraph(this.repoDir, merged.sort((a,b) => a.label.localeCompare(b.label)));
			return false;
		}
		ensureDirectory(this.repoDir);
		const latest = readGraph(this.repoDir);
		const refreshIndex = !!this.indexed || latest.some(row => row.label === INDEX_LABEL);
		const refreshed = refreshIndex ? buildProjectIndex(path.dirname(this.repoDir), this.indexed ?? latest).rows : undefined;
		const merged = new Map(latest.filter(row => !refreshed || (!isIndexedFile(row) && row.label !== INDEX_LABEL)).map(row => [row.label, row]));
		for (const row of refreshed ?? []) merged.set(row.label, row);
		for (const [label, row] of this.staged) {
			if (!label.startsWith("file:") && label !== INDEX_LABEL) merged.set(label, row);
		}
		if (this.staged.size || refreshed) writeGraph(this.repoDir, [...merged.values()].sort((a, b) => a.label.localeCompare(b.label)));
		for (const [kind, name] of [["note", "knowledge.jsonl"], ["approach", "experience.jsonl"], ["checkpoint", "knowledge.jsonl"]] as const) {
			const file = path.join(this.repoDir, name);
			const known = new Set(readRows(file).map((row) => row.id));
			for (const row of this.records.filter((item) => item.kind === kind)) {
				if (!known.has(row.id)) { appendRow(file, row); known.add(row.id); }
			}
		}
		// Do not discard original inputs or evidence until verified completion and
		// successful durable consolidation. The normal transcript still exists.
		fs.rmSync(this.taskDir, { recursive: true, force: true });
		return true;
	}
}
