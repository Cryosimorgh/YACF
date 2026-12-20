// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { mkdtempSync, readdirSync, rmSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { YacfMemory } from "./yacf-memory";
import { createYacfMemoryTool } from "./yacf-memory-tools";
import { TaskReference } from "./task-reference";

describe("task reference", () => {
	let dir: string;
	let ref: TaskReference;
	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), "reference-"));
		ref = new TaskReference("chat", dir);
	});
	afterEach(() => rmSync(dir, { recursive: true, force: true }));

	it("ignores unstaged turns, separates chats and expires temporary files", () => {
		ref.deliver("synthetic");
		expect(readdirSync(dir)).toEqual([]);
		ref.enable([{ kind: "history", text: "original" }]);
		expect(new TaskReference("other", dir).brief()).toBe("");
		const journal = join(dir, "tasks", readdirSync(join(dir, "tasks"))[0]!, "context.jsonl");
		const rows = readFileSync(journal, "utf8").trim().split("\n").map(line => JSON.parse(line));
		writeFileSync(journal, rows.map(row => JSON.stringify({ ...row, at: 0 })).join("\n") + "\n");
		expect(ref.brief()).toBe("");
		expect(existsSync(journal)).toBe(false);
	});

	it("uses one searchable record for delivery, oversized input and tool lookup", async () => {
		const memory = new YacfMemory(undefined, "chat", dir);
		const tool = createYacfMemoryTool(memory);
		const execute = tool.execute as (args: unknown) => Promise<unknown>;
		ref.stage("expanded", { kind: "request", text: "unique prompt" });
		expect(memory.search("unique", "task")).toEqual([]);
		ref.deliver("expanded");
		const id = memory.record("input", "oversized original user text", "unique prompt");
		expect(memory.search("unique", "task")).toHaveLength(1);
		expect(memory.read(id).text).toBe("unique prompt");
		expect(await execute({ op: "reference_read", id: "1" })).toMatchObject({ text: "unique prompt" });
		await execute({ op: "reference_update", id: "1", label: "goal", text: "run tests" });
		expect(ref.brief()).toContain("run tests");
		expect(ref.brief(false)).not.toContain("reference_update");
		const evidence = memory.record("tool", "result", "preserved evidence");
		ref.clear();
		expect(memory.read(evidence).text).toBe("preserved evidence");
		expect(() => memory.read(id)).toThrow();
	});

	it("migrates the previous sheet once and keeps the journal usable", () => {
		const legacy = join(dir, "temporary-references", createHash("sha256").update("chat").digest("hex") + ".json");
		mkdirSync(join(dir, "temporary-references"));
		const memory = new YacfMemory(undefined, "chat", dir);
		memory.record("input", "user request", "legacy");
		writeFileSync(legacy, JSON.stringify({ inputs: { 1: { kind: "request", text: "legacy" } },
			pending: {}, reviewedThrough: 1, understanding: "scope", remainingWork: "verify" }));
		expect(ref.brief()).toContain("verify");
		expect(existsSync(legacy)).toBe(false);
		expect(memory.search("legacy", "task")).toHaveLength(1);
		expect(memory.reference.lookup("1").text).toBe("legacy");
	});

	it("keeps exact input across restarts, without expanding attachments or replaying queued work", () => {
		const original = "@file " + "x".repeat(10000) + " end";
		ref.stage("expanded", { text: original, kind: "request", images: 1 });
		ref.deliver("expanded");
		ref.deliver("expanded");
		ref.stage("later", { text: "deferred", kind: "queue" });
		const reopened = new TaskReference("chat", dir);
		expect(reopened.lookup("1", 10006).text).toBe(" end");
		expect(reopened.brief()).not.toContain("deferred");
		expect(reopened.brief().length).toBeLessThan(3500);
		expect(() => reopened.lookup("2")).toThrow();
		reopened.deliver("later");
		expect(ref.lookup("2").text).toBe("deferred");
	});

	it("preserves corrections against stale status updates and clears on disable", () => {
		ref.enable([{ kind: "history", text: "initial" }]);
		ref.update(1, "agreed plan", "verify");
		ref.stage("correction", { text: "change target", kind: "steer" });
		ref.deliver("correction", "shove");
		expect(() => ref.update(1, "obsolete", "Done")).toThrow();
		expect(ref.brief()).toContain("change target");
		expect(ref.lookup("2").kind).toBe("shove");
		ref.answer("yes");
		ref.copyTo("resume");
		expect(new TaskReference("resume", dir).lookup("3").text).toBe("yes");
		ref.clear();
		expect(ref.brief()).toBe("");
	});
});
