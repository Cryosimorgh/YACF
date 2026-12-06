import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const YACF_MEMORY_MARKER = "# YACF persistent task memory";
const MAX_PREVIEW = 3600;
const MAX_RECORD = 32 * 1024 * 1024;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export interface MemoryRecord {
	id: string;
	kind: "input" | "tool" | "note" | "approach" | "graph" | "checkpoint";
	text: string;
	label: string;
	at: number;
	outcome?: "success" | "failure" | "unknown";
	evidence?: string;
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

function writeRows(file: string, rows: readonly MemoryRecord[]): void {
	const tmp = file + "." + randomUUID() + ".tmp";
	try {
		fs.writeFileSync(tmp, rows.map((row) => JSON.stringify(row)).join("\n") + (rows.length ? "\n" : ""), { flag: "wx", mode: 0o600 });
		if (fs.existsSync(file) && fs.lstatSync(file).isSymbolicLink()) throw new Error("Unsafe memory file.");
		fs.renameSync(tmp, file);
	} finally {
		fs.rmSync(tmp, { force: true });
	}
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

export function memorySearch(rows: readonly MemoryRecord[], query: string, limit = 8): Array<Omit<MemoryRecord, "text"> & { preview: string }> {
	const terms = query.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 12);
	return rows.map((row) => {
		const searchable = (row.label + " " + row.text).toLowerCase();
		const score = terms.reduce((sum, term) => sum + Number(searchable.includes(term)), 0);
		return { row, score };
	}).filter(({ score }) => !terms.length || score > 0)
		.sort((a, b) => b.score - a.score || b.row.at - a.row.at)
		.slice(0, Math.min(12, Math.max(1, limit)))
		.map(({ row: { text, ...row } }) => ({ ...row, preview: text.slice(0, 320) }));
}

/** Session-local raw evidence; frozen repository snapshot; staged graph writes. */
export class YacfMemory {
	readonly taskDir: string;
	readonly repoDir?: string;
	private readonly journal: string;
	private readonly graph: MemoryRecord[];
	private readonly knowledge: MemoryRecord[];
	private readonly approaches: MemoryRecord[];
	private readonly global: MemoryRecord[];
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
		this.graph = this.repoDir ? readRows(path.join(this.repoDir, "graph.jsonl")) : [];
		this.knowledge = this.repoDir ? readRows(path.join(this.repoDir, "knowledge.jsonl")) : [];
		this.approaches = this.repoDir ? readRows(path.join(this.repoDir, "experience.jsonl")) : [];
		this.global = readRows(path.join(home, "experience.jsonl"));
		for (const record of this.records) if (record.kind === "graph") this.staged.set(record.label, record);
	}

	record(kind: MemoryRecord["kind"], label: string, text: string, outcome?: MemoryRecord["outcome"], evidence?: string): string {
		if (Buffer.byteLength(text) > MAX_RECORD) throw new Error("Memory record exceeds 32 MiB.");
		const id = hash(JSON.stringify([kind, label, text, outcome, evidence]));
		if (this.records.some((row) => row.id === id)) return id;
		const row: MemoryRecord = { id, kind, label, text, at: Date.now(), outcome, evidence };
		appendRow(this.journal, row);
		this.records.push(row);
		if (kind === "graph") this.staged.set(label, row);
		return id;
	}

	search(query: string, scope = "all", limit = 8) {
		const rows = scope === "graph" ? this.graph : scope === "task" ? this.records :
			scope === "repo" ? [...this.knowledge, ...this.approaches] :
			scope === "global" ? this.global : [...this.graph, ...this.knowledge, ...this.approaches, ...this.global, ...this.records];
		return memorySearch(rows, query, limit);
	}

	read(id: string, offset = 0, chars = MAX_PREVIEW) {
		const row = [...this.records, ...this.graph, ...this.knowledge, ...this.approaches, ...this.global].find((item) => item.id === id);
		if (!row) throw new Error("Unknown memory record.");
		const start = Math.max(0, Math.floor(offset));
		const count = Math.min(MAX_PREVIEW, Math.max(1, Math.floor(chars)));
		const text = row.text.slice(start, start + count);
		return { id, label: row.label, kind: row.kind, offset: start, text, next: start + text.length < row.text.length ? start + text.length : null, length: row.text.length };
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
		if (!this.finished || !this.repoDir) return false;
		ensureDirectory(this.repoDir);
		const graphFile = path.join(this.repoDir, "graph.jsonl");
		const merged = new Map(readRows(graphFile).map((row) => [row.label, row]));
		for (const [label, row] of this.staged) merged.set(label, row);
		if (this.staged.size) writeRows(graphFile, [...merged.values()]);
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
