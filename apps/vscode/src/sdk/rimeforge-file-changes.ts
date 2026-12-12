// Exact-content rollback journal for edits made by RimeForge's editor/patch tools.
// Deliberately does not infer ownership from Git status or terminal commands.
import fs from "node:fs/promises"
import path from "node:path"
import { createHash, randomUUID } from "node:crypto"

const MAX_FILE = 1024 * 1024
const MAX_TOTAL = 24 * 1024 * 1024
const MAX_CHANGES = 300
type Snapshot = { data: Buffer; mode: number } | null
export type ChangePrompt = { id: string; ordinal: number; preview: string }
export type FileChange = {
	id: string; sessionId: string; prompt?: ChangePrompt; cwd: string; file: string; before: Snapshot; after: Snapshot; at: number
}
export type ProposedChange = { cwd: string; file: string; before: Snapshot; expected: Buffer | null }
const equal = (a: Snapshot, b: Snapshot) => a === null || b === null ? a === b : a.mode === b.mode && a.data.equals(b.data)
const bytes = (entry: FileChange) => (entry.before?.data.length ?? 0) + (entry.after?.data.length ?? 0)

function inside(root: string, file: string) {
	const relative = path.relative(root, file)
	return relative.length > 0 && relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative)
}

async function resolveSafe(cwd: string, file: string) {
	const root = await fs.realpath(cwd)
	const target = path.resolve(cwd, file)
	if (!inside(path.resolve(cwd), target)) throw new Error("Change is outside the workspace")
	const canonical = path.resolve(root, path.relative(path.resolve(cwd), target))
	// Walk existing parents, refusing links and paths redirected outside the workspace.
	const parts = path.relative(root, canonical).split(path.sep)
	let parent = root
	for (const part of parts.slice(0, -1)) {
		parent = path.join(parent, part)
		try {
			const stat = await fs.lstat(parent)
			if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("Unsafe change path")
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error
			break
		}
	}
	if (!inside(root, canonical)) throw new Error("Unsafe change path")
	return canonical
}

async function read(file: string): Promise<Snapshot> {
	try {
		const stat = await fs.lstat(file)
		if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_FILE) throw new Error("File is not a supported regular text file")
		const data = await fs.readFile(file)
		if (data.length > MAX_FILE || data.includes(0) || !Buffer.from(data.toString("utf8")).equals(data)) throw new Error("Binary or oversized file")
		return { data, mode: stat.mode & 0o777 }
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return null
		throw error
	}
}

export class FileChangeJournal {
	private rows: FileChange[] = []
	private listeners = new Set<() => void>()
	private rollingBack = false
	constructor(private readonly storage?: string) {}
	private directory(cwd: string) {
		if (!this.storage) throw new Error("Persistence not configured")
		return path.join(this.storage, createHash("sha256").update(process.platform === "win32" ? cwd.toLowerCase() : cwd).digest("hex"))
	}
	private recordPath(row: FileChange) { return path.join(this.directory(row.cwd), row.id + ".json") }
	private async persist(row: FileChange) {
		if (!this.storage) return
		const dir = this.directory(row.cwd)
		await fs.mkdir(dir, { recursive: true, mode: 0o700 })
		const encode = (s: Snapshot) => s === null ? null : { data: s.data.toString("base64"), mode: s.mode }
		const temp = path.join(dir, "." + row.id + ".tmp")
		try {
			await fs.writeFile(temp, JSON.stringify({ ...row, before: encode(row.before), after: encode(row.after) }), { flag: "wx", mode: 0o600 })
			await fs.rename(temp, this.recordPath(row))
		} finally { await fs.rm(temp, { force: true }).catch(() => {}) }
	}
	/** Load only selected canonical workspaces. Separate record files prevent
	 * simultaneous windows from overwriting each other's journal updates. */
	async refresh(roots: readonly string[]) {
		if (!this.storage) return
		const loaded: FileChange[] = []
		const canonical = new Set<string>()
		for (const root of roots) {
			try { canonical.add(await fs.realpath(root)) } catch { /* Closed or missing workspace. */ }
		}
		for (const cwd of canonical) {
			const dir = this.directory(cwd)
			let names: string[]
			try { names = await fs.readdir(dir) } catch (error) {
				if ((error as NodeJS.ErrnoException).code === "ENOENT") continue
				throw error
			}
			for (const name of names) {
				if (!/^[a-f0-9-]{36}\.json$/.test(name)) continue
				try {
					const file = path.join(dir, name)
					const stat = await fs.lstat(file)
					if (!stat.isFile() || stat.size > 3 * MAX_FILE) continue
					const row = JSON.parse(await fs.readFile(file, "utf8"))
					if (!row || row.id + ".json" !== name || typeof row.sessionId !== "string" ||
						row.cwd !== cwd || typeof row.file !== "string" || !inside(cwd, row.file) ||
						!Number.isFinite(row.at)) continue
					const decode = (s: unknown): Snapshot => {
						if (s === null) return null
						if (!s || typeof s !== "object" || !("data" in s) || !("mode" in s) ||
							typeof s.data !== "string" || typeof s.mode !== "number" ||
							!Number.isInteger(s.mode) || s.mode < 0 || s.mode > 0o777 ||
							s.data.length > Math.ceil(MAX_FILE / 3) * 4) throw new Error("Invalid snapshot")
						const data = Buffer.from(s.data, "base64")
						if (data.length > MAX_FILE || data.toString("base64") !== s.data || data.includes(0) ||
							!Buffer.from(data.toString("utf8")).equals(data)) throw new Error("Invalid snapshot content")
						return { data, mode: s.mode }
					}
					const prompt = row.prompt
					if (prompt && (typeof prompt.id !== "string" || !Number.isSafeInteger(prompt.ordinal) ||
						prompt.ordinal < 1 || typeof prompt.preview !== "string" || prompt.preview.length > 240)) continue
					loaded.push({ ...row, before: decode(row.before), after: decode(row.after) })
				} catch (error) {
					if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw new Error("Cannot read saved change " + name + ": " + String(error))
				}
			}
		}
		this.rows = [...this.rows.filter(row => !canonical.has(row.cwd)), ...loaded].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id))
	}
	subscribe(listener: () => void): () => void {
		this.listeners.add(listener)
		return () => { this.listeners.delete(listener) }
	}
	private changed() {
		for (const listener of this.listeners) listener()
	}
	list(): readonly FileChange[] { return [...this.rows].reverse() }
	async propose(cwd: string, file: string, transform: (before: string | undefined) => string | null): Promise<ProposedChange> {
		const safe = await resolveSafe(cwd, file)
		const before = await read(safe)
		const result = transform(before?.data.toString("utf8"))
		const expected = result === null ? null : Buffer.from(result)
		if (expected && (expected.length > MAX_FILE || expected.includes(0))) throw new Error("Unsupported change size or content")
		return { cwd: await fs.realpath(cwd), file: safe, before, expected }
	}
	async commit(sessionId: string, proposal: ProposedChange, prompt?: ChangePrompt) {
		const file = await resolveSafe(proposal.cwd, proposal.file)
		const after = await read(file)
		if (proposal.expected === null ? after !== null : !after?.data.equals(proposal.expected)) return
		if (equal(proposal.before, after)) return
		const row: FileChange = { id: randomUUID(), sessionId, prompt, cwd: proposal.cwd, file, before: proposal.before, after, at: Date.now() }
		await this.persist(row)
		if (!this.rows.some(existing => existing.id === row.id)) this.rows.push(row)
		// Production history is durable, not a silently evicted memory cache.
		if (this.storage) { this.changed(); return }
		let total = this.rows.reduce((sum, row) => sum + bytes(row), 0)
		while (this.rows.length > MAX_CHANGES || total > MAX_TOTAL) {
			const removed = this.rows.shift()
			if (removed) total -= bytes(removed)
		}
		this.changed()
	}
	async rollback(id: string, canWrite: () => boolean) {
		if (this.rollingBack) throw new Error("Another rollback is in progress")
		let row = this.rows.find(change => change.id === id)
		if (!row) throw new Error("Change no longer available")
		if (this.storage) {
			await this.refresh([row.cwd])
			row = this.rows.find(change => change.id === id)
			if (!row) throw new Error("Change no longer available")
		}
		if (this.rows.some(change => change.file === row.file && this.rows.indexOf(change) > this.rows.indexOf(row))) {
			throw new Error("Roll back newer edits to this file first")
		}
		this.rollingBack = true
		try {
			const file = await resolveSafe(row.cwd, row.file)
			if (!canWrite()) throw new Error("Stop the active agent or save your unsaved editor changes before rollback")
			const current = await read(file)
			if (!equal(current, row.after)) throw new Error("File has changed since this edit. Rollback refused to preserve newer work.")
			if (!canWrite()) throw new Error("Workspace became busy or the editor has unsaved changes")
			if (row.before === null) {
				// A newly created file can be removed only when its content still matches.
				await fs.unlink(file)
			} else if (current === null) {
				// Restore a deleted file exclusively; never overwrite a newly created one.
				await fs.writeFile(file, row.before.data, { flag: "wx", mode: row.before.mode })
			} else {
				// Stage next to the target; recheck before replacing. Preserve mode.
				const temp = file + ".rimeforge-" + randomUUID() + ".tmp"
				try {
					await fs.writeFile(temp, row.before.data, { flag: "wx", mode: row.before.mode })
					await fs.chmod(temp, row.before.mode)
					if (!canWrite() || !equal(await read(await resolveSafe(row.cwd, file)), row.after)) throw new Error("File changed during rollback")
					await fs.rename(temp, file)
				} finally { await fs.rm(temp, { force: true }).catch(() => {}) }
			}
			if (this.storage) await fs.rename(this.recordPath(row), this.recordPath(row) + ".rolledback")
			this.rows = this.rows.filter(change => change.id !== id)
			this.changed()
		} finally { this.rollingBack = false }
	}
}
