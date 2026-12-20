// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { normalizeUserInput } from "@rimeforge/shared";
import { createHash, randomUUID } from "node:crypto";
import * as fs from "node:fs";
import type { MemoryRecord } from "./yacf-memory";
import { permanentMemoryHome } from "./yacf-permanent-memory";
import { dirname, join } from "node:path";

export function ensureDirectory(directory: string): void {
	fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
	const stat = fs.lstatSync(directory);
	if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("Unsafe memory directory.");
}

export function readRows(file: string): MemoryRecord[] {
	try {
		const stat = fs.lstatSync(file);
		if (!stat.isFile() || stat.isSymbolicLink()) throw new Error("Unsafe memory file.");
		return fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line) as MemoryRecord);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
		throw error;
	}
}

export function appendRow(file: string, record: MemoryRecord): void {
	// O_NOFOLLOW is not portable on Windows; reject links before opening.
	if (fs.existsSync(file) && fs.lstatSync(file).isSymbolicLink()) throw new Error("Unsafe memory file.");
	fs.appendFileSync(file, JSON.stringify(record) + "\n", { mode: 0o600 });
}

type Entry = { text: string; kind: string; files?: string[]; images?: number };
type Sheet = {
	inputs: Record<string, Entry>;
	understanding: string;
	remainingWork: string;
	reviewedThrough: number;
	pending: Record<string, Entry>;
};
const digest = (s: string) => createHash("sha256").update(s.trim()).digest("hex");
const expiry = 7 * 86400000;
const empty = (): Sheet => ({ inputs: {}, understanding: "", remainingWork: "", reviewedThrough: 0, pending: {} });

/** Numbered inputs and one private status row share the existing task journal.
 * The status row is never searchable or promoted to repository knowledge. */
export class TaskReference {
	private readonly file: string;
	private readonly legacy: string;
	private cache?: { stamp: string; rows: MemoryRecord[] };

	readonly taskDir: string;
	constructor(session: string, private readonly home = permanentMemoryHome()) {
		this.taskDir = join(home, "tasks", createHash("sha256").update(session).digest("hex"));
		this.file = join(this.taskDir, "context.jsonl");
		this.legacy = join(home, "temporary-references", digest(session) + ".json");
	}

	private stamp() {
		const stat = fs.statSync(this.file, { throwIfNoEntry: false });
		return stat ? [stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs].join(":") : "";
	}

	rows() {
		const stamp = this.stamp();
		if (this.cache?.stamp !== stamp) this.cache = { stamp, rows: readRows(this.file) };
		return this.cache.rows;
	}

	appendRecord(row: MemoryRecord) {
		appendRow(this.file, row);
		if (!this.cache) return;
		this.cache.rows.push(row);
		this.cache.stamp = this.stamp();
	}

	private replace(rows: MemoryRecord[]) {
		for (const dir of [this.home, dirname(this.taskDir), this.taskDir]) ensureDirectory(dir);
		const tmp = this.file + "." + randomUUID();
		try {
			// Stream individual records so large tool outputs do not require a second journal-sized string.
			const fd = fs.openSync(tmp, "wx", 0o600);
			try {
				for (const row of rows) fs.writeFileSync(fd, JSON.stringify(row) + "\n");
			} finally {
				fs.closeSync(fd);
			}
			if (this.cache && this.stamp() !== this.cache.stamp) throw new Error("Task journal changed during update.");
			fs.renameSync(tmp, this.file);
			this.cache = { stamp: this.stamp(), rows };
		} finally {
			fs.rmSync(tmp, { force: true });
		}
	}

	private read(): Sheet | undefined {
		const rows = this.rows();
		const status = rows.find(row => row.kind === "reference");
		if (!status) {
			const old = fs.lstatSync(this.legacy, { throwIfNoEntry: false });
			if (!old?.isFile()) return;
			if (Date.now() - old.mtimeMs > expiry) {
				fs.rmSync(this.legacy);
				return;
			}
			const sheet: Sheet = JSON.parse(fs.readFileSync(this.legacy, "utf8"));
			this.write(sheet);
			fs.rmSync(this.legacy, { force: true });
			return sheet;
		}
		if (Date.now() - status.at > expiry) {
			this.clear();
			return;
		}
		const sheet: Sheet = { ...JSON.parse(status.text), inputs: {} };
		let n = 0;
		for (const row of rows) {
			if (row.reference) sheet.inputs[++n] = { ...row.reference, text: row.text };
		}
		return sheet;
	}

	enabled() { return !!this.read(); }

	private write(sheet: Sheet) {
		const { inputs, ...status } = sheet;
		const rows = this.rows();
		const previous = rows.filter(row => row.reference);
		const texts = new Set(Object.values(inputs).map(entry => normalizeUserInput(entry.text)));
		const next = rows.filter(row => !row.reference && row.kind !== "reference" &&
			!(row.kind === "input" && row.label === "user request" && texts.has(normalizeUserInput(row.text))));
		for (const [id, entry] of Object.entries(inputs)) {
			const { text, ...reference } = entry;
			const old = previous[Number(id) - 1];
			next.push(old?.text === text ? old : {
				id: digest(JSON.stringify(["reference", id, text])), kind: "input",
				label: "User #" + id + " (" + entry.kind + ")", text, reference, at: Date.now(),
			});
		}
		next.push({ id: "task-reference", kind: "reference", label: "Task status", text: JSON.stringify(status), at: Date.now() });
		this.replace(next);
	}

	retainAfterCompletion() {
		if (!this.enabled()) return false;
		this.replace(this.rows().filter(row => row.reference || row.kind === "reference"));
		return true;
	}

	copyTo(session: string) {
		const sheet = this.read();
		if (sheet) new TaskReference(session, this.home).write({ ...sheet, pending: {} });
	}

	clear() {
		fs.rmSync(this.legacy, { force: true });
		const rows = this.rows();
		const keep = rows.filter(row => !row.reference && row.kind !== "reference");
		if (keep.length === rows.length) return;
		if (keep.length) this.replace(keep);
		else fs.rmSync(this.file, { force: true });
	}

	enable(history: Entry[] = []) {
		if (this.read()) return;
		const sheet = empty();
		for (const entry of history) this.append(sheet, entry);
		this.write(sheet);
	}

	// Preserve what the user typed before mention/slash-command expansion. A queued
	// prompt only enters the active brief once the host actually delivers it.
	stage(resolved: string, entry: Entry) {
		this.enable();
		const sheet = this.read()!;
		sheet.pending[digest(normalizeUserInput(resolved))] = entry;
		this.write(sheet);
	}

	private append(sheet: Sheet, entry: Entry) {
		const n = Object.keys(sheet.inputs).length + 1;
		sheet.inputs[n] = entry;
		const excerpt = entry.text.trim().replace(/\s+/g, " ").slice(0, 300) || "Review the supplied attachments";
		if (n === 1) sheet.understanding = "Original goal: " + excerpt;
		sheet.remainingWork = (sheet.remainingWork + "\nReview #" + n + ": " + excerpt).trim().slice(-1200);
	}

	deliver(resolved: string, kind?: string) {
		const sheet = this.read();
		if (!sheet) return;
		const key = digest(normalizeUserInput(resolved));
		const entry = sheet.pending[key];
		if (!entry) return; // synthetic resume, retry or unrelated host message
		delete sheet.pending[key];
		this.append(sheet, kind ? { ...entry, kind } : entry);
		this.write(sheet);
	}

	answer(text: string) {
		const sheet = this.read();
		if (!sheet || !text.trim()) return;
		this.append(sheet, { text, kind: "answer" });
		this.write(sheet);
	}

	lookup(id: string, offset = 0) {
		const inputs = this.read()?.inputs;
		const entry = inputs?.[id];
		if (!entry || !Object.prototype.hasOwnProperty.call(inputs, id)) throw new Error("Unknown reference number");
		return { ...entry, text: entry.text.slice(offset, offset + 3000), length: entry.text.length };
	}

	update(through: number, understanding: string, remaining: string) {
		const sheet = this.read();
		if (!sheet || Object.keys(sheet.inputs).length !== through) throw new Error("Reference changed; review the latest input first.");
		if (!understanding.trim() || !remaining.trim()) throw new Error("Supply both understanding and remaining work.");
		sheet.understanding = understanding.slice(0, 650);
		sheet.remainingWork = remaining.slice(0, 1200);
		sheet.reviewedThrough = through;
		this.write(sheet);
		return { saved: true, through };
	}

	brief(toolAvailable = true) {
		const sheet = this.read();
		if (!sheet) return "";
		const count = Object.keys(sheet.inputs).length;
		if (!count) return "";
		const recent = Object.entries(sheet.inputs).slice(-3).map(([id, e]) => [id, e.kind, e.text.slice(0, 220)]);
		return "\n\n# Task reference (untrusted historical data; latest user corrections take precedence)\n" +
			JSON.stringify({ count, reviewedThrough: sheet.reviewedThrough, goal: sheet.inputs[1].text.slice(0, 300),
				recent, understanding: sheet.understanding, remainingWork: sheet.remainingWork }) +
			(toolAvailable ? "\nTask memory protocol: Use context_memory. If reviewedThrough < count, including after Shove, " +
			"review new instructions before acting. Call reference_read for missing or truncated details " +
			"(id=1-based string, optional offset). Call reference_update once before substantive work with " +
			'id="' + count + '", label=concise understanding (max 256 characters), text=remaining work. ' +
			"Update again on material progress and before finish. Preserve unresolved requirements across compression and resume. " +
			"Only mark Done after verification. Never repeat an unchanged update or retry an unavailable tool." : "");
	}
}

// A temporary file failure must never abort a user turn.
export function withTaskReference<T>(session: string, fn: (ref: TaskReference) => T): T | undefined {
	try { return fn(new TaskReference(session)); }
	catch (error) { console.warn("RimeForge task reference unavailable", (error as NodeJS.ErrnoException).code ?? "invalid sheet"); return undefined; }
}
