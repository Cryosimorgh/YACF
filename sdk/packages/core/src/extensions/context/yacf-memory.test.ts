import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { YacfMemory } from "./yacf-memory";
import { ToolResultCache } from "../../session/services/tool-result-cache";

describe("YACF persistent memory", () => {
	let temp: string, repo: string, home: string;
	beforeEach(() => {
		temp = fs.mkdtempSync(path.join(os.tmpdir(), "yacf-memory-"));
		repo = path.join(temp, "repo");
		home = path.join(temp, "home");
		fs.mkdirSync(repo);
		execFileSync("git", ["init", repo], { stdio: "ignore" });
	});
	afterEach(() => fs.rmSync(temp, { recursive: true, force: true }));
	it("preserves evidence across instances and freezes graph until verified completion", () => {
		const a = new YacfMemory(repo, "test", home);
		const id = a.record("tool", "read", "important evidence");
		expect(a.record("tool", "read", "important evidence")).toBe(id);
		a.stageGraph("module", "src/module.ts depends on core");
		expect(a.search("module", "graph")).toHaveLength(0);
		expect(a.consolidate()).toBe(false);
		const b = new YacfMemory(repo, "test", home);
		expect(b.read(id).text).toBe("important evidence");
		b.record("note", "verified finding", "test passes");
		b.markVerified("Verified test output");
		expect(b.consolidate()).toBe(true);
		expect(fs.existsSync(b.taskDir)).toBe(false);
		expect(new YacfMemory(repo, "next", home).search("module", "graph")).toHaveLength(1);
	});
	it("keeps cached output after idle expiration and runtime recreation", () => {
		const a = new ToolResultCache("session");
		const cacheDir = path.join(temp, "cache");
		a.setDiskDirectory(cacheDir);
		const uri = a.store("call", "output")!;
		for (let i = 0; i < 10; i++) a.advanceIteration();
		expect(a.read(uri)).toBe("output");
		const b = new ToolResultCache("session");
		b.setDiskDirectory(cacheDir);
		expect(b.uriFor("call")).toBe(uri);
		expect(b.read(uri)).toBe("output");
		expect(() => b.read(uri.replace("session", "other"))).toThrow();
	});
	it("bounds retrieval and never deletes an unfinished task", () => {
		const a = new YacfMemory(repo, "test", home);
		const id = a.record("input", "request", "x".repeat(20000));
		expect(a.read(id, 0, 20000).text.length).toBe(3600);
		expect(a.consolidate()).toBe(false);
		expect(fs.existsSync(a.taskDir)).toBe(true);
	});
});
