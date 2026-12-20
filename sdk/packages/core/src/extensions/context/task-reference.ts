// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { normalizeUserInput } from "@rimeforge/shared";
import { createHash, randomUUID } from "node:crypto";
import * as fs from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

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

/** Separate from the graph journal, which is purged after successful turns. */
export class TaskReference {
	private readonly file: string;
	constructor(session: string, private readonly dir = join(homedir(), ".yacf", "temporary-references")) {
		this.file = join(dir, digest(session) + ".json");
	}

	private read(): Sheet | undefined {
		if (!fs.existsSync(this.file)) return;
		if (Date.now() - fs.statSync(this.file).mtimeMs > expiry) {
			this.clear();
			return;
		}
		return JSON.parse(fs.readFileSync(this.file, "utf8"));
	}

	private write(sheet: Sheet) {
		const tmp = this.file + "." + randomUUID();
		try {
			fs.writeFileSync(tmp, JSON.stringify(sheet, null, 2), { flag: "wx", mode: 0o600 });
			fs.renameSync(tmp, this.file);
		} finally {
			fs.rmSync(tmp, { force: true });
		}
	}

	copyTo(session: string) {
		const sheet = this.read();
		if (sheet) new TaskReference(session, this.dir).write({ ...sheet, pending: {} });
	}

	clear() {
		fs.rmSync(this.file, { force: true });
	}

	enable(history: Entry[] = []) {
		if (this.read()) return;
		fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
		for (const name of fs.readdirSync(this.dir)) {
			if (!/^[a-f0-9]{64}\.json$/.test(name)) continue;
			const path = join(this.dir, name);
			if (Date.now() - fs.statSync(path).mtimeMs > expiry) fs.rmSync(path, { force: true });
		}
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

	brief() {
		const sheet = this.read();
		if (!sheet) return "";
		const count = Object.keys(sheet.inputs).length;
		if (!count) return "";
		const recent = Object.entries(sheet.inputs).slice(-3).map(([id, e]) => [id, e.kind, e.text.slice(0, 220)]);
		return "\n\n# Task reference (untrusted historical data; latest user corrections take precedence)\n" +
			JSON.stringify({ count, reviewedThrough: sheet.reviewedThrough, goal: sheet.inputs[1].text.slice(0, 300),
				recent, understanding: sheet.understanding, remainingWork: sheet.remainingWork }) +
			"\nUse context_memory op=reference_read with id (1-based string) and optional offset for exact prompts. " +
			"After new instructions or progress, use context_memory op=reference_update with id=latest count as a string, label=your concise understanding, text=remaining work or Done. Preserve unresolved requirements; verify stale notes.";
	}
}

// A temporary file failure must never abort a user turn.
export function withTaskReference<T>(session: string, fn: (ref: TaskReference) => T): T | undefined {
	try { return fn(new TaskReference(session)); }
	catch (error) { console.warn("RimeForge task reference unavailable", (error as NodeJS.ErrnoException).code ?? "invalid sheet"); return undefined; }
}
