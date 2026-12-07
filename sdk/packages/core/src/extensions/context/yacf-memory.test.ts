import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildProjectIndex, locateInGraph } from "./project-graph-index";
import { YacfMemory } from "./yacf-memory";
import { planYacfInput, projectYacfLargeInputs } from "./yacf-input-projection";
import type { MessageWithMetadata } from "@cline/shared";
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
	it("disambiguates colliding C# methods including Allman-style generic class declarations", () => {
		for (const name of ["SwissTable", "SharedModuleEdit"]) {
			fs.writeFileSync(path.join(repo, name + ".cs"),
				"public class " + name + "<TKey, TValue>\n{\n    public TValue Find(TKey key)\n    {\n        return default;\n    }\n}\n");
		}
		fs.writeFileSync(path.join(repo, "ignored.meta"), "Unity metadata");
		const { rows, coverage } = buildProjectIndex(repo, []);
		expect(coverage.indexed).toBe(2);
		expect(coverage.trackedAndUnignoredFiles).toBe(3);
		const ambiguous = locateInGraph(repo, rows, "Find");
		expect(ambiguous.ambiguity?.count).toBe(2);
		const qualified = locateInGraph(repo, rows, "SwissTable<TKey,TValue>.Find");
		expect(qualified.matches[0]?.path).toBe("SwissTable.cs");
		expect(qualified.matches[0]?.symbols.some(symbol => symbol.qualified === "SwissTable.Find")).toBe(true);
	});
	it("partitions oversized input losslessly with bounded chunks", () => {
		const input = "first\n" + "middle ".repeat(2000) + "\nlast";
		const chunks = planYacfInput(input);
		expect(chunks.length).toBeGreaterThan(1);
		expect(chunks.map(chunk => input.slice(chunk.offset, chunk.end)).join("")).toBe(input);
		expect(chunks.every(chunk => chunk.end - chunk.offset <= 3200)).toBe(true);
	});
	it("offloads oversized text without mutating canonical messages or tool results", () => {
		const memory = new YacfMemory(repo, "oversize", home);
		const original = "important requirement\n".repeat(10000);
		const messages: MessageWithMetadata[] = [
			{ role: "user", content: original },
			{ role: "assistant", content: "working" },
		];
		const result = projectYacfLargeInputs({ messages, systemPrompt: "system", tools: [], modelInfo: { contextWindow: 8192, maxInputTokens: 7000 }, memory });
		expect(result[0].content).not.toBe(original);
		expect(messages[0].content).toBe(original);
		expect(result[1]).toBe(messages[1]);
		const row = memory.search("oversized original", "task")[0];
		expect(memory.read(row.id).text).toBe(original.slice(0, 3600));
		expect(memory.read(row.id).next).toBe(3600);
	});
	it("bounds retrieval and never deletes an unfinished task", () => {
		const a = new YacfMemory(repo, "test", home);
		const id = a.record("input", "request", "x".repeat(20000));
		expect(a.read(id, 0, 20000).text.length).toBe(3600);
		expect(a.consolidate()).toBe(false);
		expect(fs.existsSync(a.taskDir)).toBe(true);
	});
});
