import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { FileChangeJournal } from "./rimeforge-file-changes"

describe("RimeForge changed files", () => {
	let root: string
	let journal: FileChangeJournal
	beforeEach(async () => {
		root = await fs.mkdtemp(path.join(os.tmpdir(), "rimeforge-changes-"))
		journal = new FileChangeJournal()
	})
	afterEach(async () => { await fs.rm(root, { recursive: true, force: true }) })
	async function edit(file: string, text: string | null, session = "session-a") {
		const proposal = await journal.propose(root, file, () => text)
		const target = path.join(root, file)
		if (text === null) await fs.unlink(target)
		else await fs.writeFile(target, text)
		await journal.commit(session, proposal)
		return journal.list()[0]
	}
	it("rolls back a modified file without reverting another file", async () => {
		await fs.writeFile(path.join(root, "a.txt"), "before")
		const a = await edit("a.txt", "after")
		await edit("b.txt", "new")
		await journal.rollback(a.id, () => true)
		expect(await fs.readFile(path.join(root, "a.txt"), "utf8")).toBe("before")
		expect(await fs.readFile(path.join(root, "b.txt"), "utf8")).toBe("new")
		expect(journal.list()).toHaveLength(1)
	})
	it("handles file creation and deletion, including empty files", async () => {
		const added = await edit("new.txt", "")
		await journal.rollback(added.id, () => true)
		await expect(fs.stat(path.join(root, "new.txt"))).rejects.toMatchObject({ code: "ENOENT" })
		await fs.writeFile(path.join(root, "old.txt"), "")
		const deleted = await edit("old.txt", null)
		await journal.rollback(deleted.id, () => true)
		expect(await fs.readFile(path.join(root, "old.txt"), "utf8")).toBe("")
	})
	it("refuses a rollback that would overwrite later user changes", async () => {
		const row = await edit("a.txt", "agent")
		await fs.writeFile(path.join(root, "a.txt"), "user")
		await expect(journal.rollback(row.id, () => true)).rejects.toThrow("File has changed")
		expect(await fs.readFile(path.join(root, "a.txt"), "utf8")).toBe("user")
	})
	it("keeps changes attributable to their sessions and enforces same-file reverse order", async () => {
		const first = await edit("a.txt", "one", "session-a")
		const second = await edit("a.txt", "two", "session-b")
		expect(journal.list().map(row => row.sessionId)).toEqual(["session-b", "session-a"])
		await expect(journal.rollback(first.id, () => true)).rejects.toThrow("newer edits")
		await journal.rollback(second.id, () => true)
		await journal.rollback(first.id, () => true)
		expect(journal.list()).toHaveLength(0)
	})
	it("rejects paths outside the workspace and does not record mismatched tool output", async () => {
		await expect(journal.propose(root, "../escape.txt", () => "x")).rejects.toThrow("outside")
		const proposal = await journal.propose(root, "a.txt", () => "expected")
		await fs.writeFile(path.join(root, "a.txt"), "unexpected")
		await journal.commit("session-a", proposal)
		expect(journal.list()).toHaveLength(0)
	})
	it("refuses rollback while an agent is running or a dirty editor is present", async () => {
		const row = await edit("a.txt", "agent")
		await expect(journal.rollback(row.id, () => false)).rejects.toThrow("Stop the active agent")
		expect(await fs.readFile(path.join(root, "a.txt"), "utf8")).toBe("agent")
	})
})

describe("Persistent per-prompt edit history", () => {
	it("reloads snapshots and prompt identity after a controller is recreated", async () => {
		const base = await fs.mkdtemp(path.join(os.tmpdir(), "rf-persistent-"))
		try {
			const root = path.join(base, "workspace")
			const store = path.join(base, "journal")
			await fs.mkdir(root)
			const a = new FileChangeJournal(store)
			const first = await a.propose(root, "script.ts", () => "first")
			await fs.writeFile(path.join(root, "script.ts"), "first")
			await a.commit("chat-a", first, { id: "1", ordinal: 1, preview: "Create script" })
			const b = new FileChangeJournal(store)
			await b.refresh([root])
			expect(b.list()[0]?.prompt).toEqual({ id: "1", ordinal: 1, preview: "Create script" })
			expect(b.list()[0]?.after?.data.toString()).toBe("first")
			const next = await b.propose(root, "script.ts", () => "second")
			await fs.writeFile(path.join(root, "script.ts"), "second")
			await b.commit("chat-a", next, { id: "2", ordinal: 2, preview: "Modify script" })
			await a.refresh([root])
			expect(a.list().map(row => row.prompt?.ordinal)).toEqual([2, 1])
			await expect(a.rollback(a.list()[1].id, () => true)).rejects.toThrow("newer edits")
			await a.rollback(a.list()[0].id, () => true)
			await b.refresh([root])
			expect(b.list()).toHaveLength(1)
			expect(await fs.readFile(path.join(root, "script.ts"), "utf8")).toBe("first")
			const other = path.join(base, "other")
			await fs.mkdir(other)
			const fresh = new FileChangeJournal(store)
			await fresh.refresh([other])
			expect(fresh.list()).toHaveLength(0)
		} finally { await fs.rm(base, { recursive: true, force: true }) }
	})
})
