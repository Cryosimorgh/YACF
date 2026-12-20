// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { mkdtempSync, readdirSync, rmSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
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
		utimesSync(join(dir, readdirSync(dir)[0]!), new Date(0), new Date(0));
		expect(ref.brief()).toBe("");
		expect(readdirSync(dir)).toEqual([]);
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
