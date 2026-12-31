// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildProjectIndex, compactGraphLookup, locateInGraph, readGraphSymbols } from "./project-graph-index";
import { YacfMemory } from "./yacf-memory";
import { createYacfMemoryTool } from "./yacf-memory-tools";
import { extractStandingInstructions } from "./yacf-standing-instructions";
import { planYacfInput, projectYacfLargeInputs } from "./yacf-input-projection";
import type { MessageWithMetadata } from "@rimeforge/shared";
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
	it("consolidates tool evidence without discarding the active chat or publishing its prompts", () => {
		const memory = new YacfMemory(repo, "chat", home);
		memory.reference.enable([{ kind: "request", text: "privateprompt" }]);
		memory.reference.update(1, "scope", "remaining");
		memory.record("tool", "test", "temporarytool");
		memory.markVerified("tests passed");
		expect(memory.consolidate()).toBe(true);
		const resumed = new YacfMemory(repo, "chat", home);
		expect(resumed.reference.brief()).toContain("remaining");
		expect(resumed.search("privateprompt", "task")).toHaveLength(1);
		expect(resumed.search("privateprompt", "repo")).toHaveLength(0);
		expect(resumed.search("temporarytool", "task")).toHaveLength(0);
	});
	it("persists explicit standing instructions immediately and globally", () => {
		const a = new YacfMemory(repo, "first", home);
		expect(a.rememberStandingInstructions("Please remember to always run the relevant tests.")).toEqual({ saved: 1, existing: 0, rejected: 0 });
		expect(a.rememberStandingInstructions("remember to always run the relevant tests.").existing).toBe(1);
		const other = new YacfMemory(temp, "other-project", home);
		expect(other.standingInstructionPrompt()).toContain("Always run the relevant tests.");
		expect(other.listStandingInstructions().total).toBe(1);
		expect(other.search("relevant tests", "global")[0]?.label).toBe("user standing instruction");
		expect(other.rememberStandingInstructions("remember to always " + "x".repeat(2001)).rejected).toBe(1);
		expect(other.listStandingInstructions().total).toBe(1);
	});
	it("recalls explicit facts and learned lessons from another project and without a workspace", () => {
		const a = new YacfMemory(repo, "first", home);
		const other = new YacfMemory(undefined, "new-chat", home);
		expect(other.globalContext("Go")).toBe("");
		expect(a.rememberFacts("Remember that I prefer Go for desktop utilities.").saved).toBe(1);
		expect(a.rememberStandingInstructions("From now on, use concise answers.").saved).toBe(1);
		const lesson = a.permanent.save("lesson", "For Go HTTP requests, set timeouts.", "Go networking", "success", "Timeout regression test passed");
		expect(other.standingInstructionPrompt()).toContain("use concise answers.");
		expect(other.globalContext("Go HTTP")).toContain("prefer Go");
		expect(other.globalContext("Go HTTP")).toContain("set timeouts");
		expect(other.search("Go networking", "global")[0]?.id).toBe(lesson.id);
		expect(new YacfMemory(undefined, "restart", home).read(lesson.id).text).toBe("For Go HTTP requests, set timeouts.");
		expect(other.permanent.forget(lesson.id)).toBe(true);
		// Search deliberately returns partial term matches: the unrelated Go fact survives.
		const remaining = a.search("Go networking", "global");
		expect(remaining.map(row => row.id)).not.toContain(lesson.id);
		expect(remaining).toHaveLength(1);
		expect(remaining[0]?.preview).toContain("prefer Go for desktop utilities");
		expect(a.permanent.list().some(row => row.id === lesson.id)).toBe(false);
		expect(() => a.read(lesson.id)).toThrow("Unknown memory record.");
		const restarted = new YacfMemory(undefined, "after-forget", home);
		expect(() => restarted.read(lesson.id)).toThrow("Unknown memory record.");
		expect(restarted.globalContext("Go HTTP")).not.toContain("set timeouts");
		expect(restarted.globalContext("Go HTTP")).toContain("prefer Go");
		expect(a.rememberFacts("> Remember that quoted text is permanent.").saved).toBe(0);
		expect(a.rememberFacts("Remember I use Windows.").saved).toBe(1);
		expect(other.globalContext("Windows")).toContain("I use Windows.");
	});
	it("round-trips a learned lesson through the real tool in default-off chats and a reopened store", async () => {
		const lesson = "Never claim code compiles clean without forcing a recompile and verifying zero errors. For Unity: trigger compile, check Editor.log for error CS.";
		const writer = new YacfMemory(repo, "writer", home);
		const reader = new YacfMemory(undefined, "reader", home);
		const execute = createYacfMemoryTool(writer).execute as (args: unknown) => Promise<unknown>;
		const read = createYacfMemoryTool(reader).execute as (args: unknown) => Promise<unknown>;
		const saved = await execute({ op: "learn", text: lesson, label: "Compile verification", outcome: "failure", evidence: "Unity compiler errors remained." }) as { id: string; existing: boolean };
		expect(saved).toMatchObject({ existing: false, readable: true });
		expect(await execute({ op: "search", scope: "global", query: "Unity" })).toMatchObject([{ id: saved.id }]);
		expect(await execute({ op: "read", id: saved.id })).toMatchObject({ text: lesson });
		expect(await read({ op: "search", scope: "global", query: "Unity" })).toMatchObject([{ id: saved.id }]);
		expect(await read({ op: "read", id: saved.id })).toMatchObject({ text: lesson });
		expect(await read({ op: "search", scope: "global", query: saved.id })).toMatchObject([{ id: saved.id }]);
		expect(await read({ op: "search", scope: "global", query: "Unity?" })).toMatchObject([{ id: saved.id }]);
		expect(await read({ op: "list_global" })).toMatchObject({ total: 1, next: null, items: [{ id: saved.id, category: "lesson" }] });
		const reopened = new YacfMemory(undefined, "reopened", home);
		expect(reopened.globalContext("Unity compile")).toContain(lesson);
		expect(reopened.read(saved.id).text).toBe(lesson);
		expect(await execute({ op: "learn", text: lesson, outcome: "failure", evidence: "Reproduced." })).toMatchObject({ id: saved.id, existing: true, readable: true });
		reader.permanent.save("lesson", "A second verified technical lesson.");
		expect(await read({ op: "list_global", limit: 1 })).toMatchObject({ total: 2, next: 1 });
		expect(await read({ op: "list_global", offset: 1, limit: 1 })).toMatchObject({ total: 2, next: null });
		reader.chatDigests.setEnabled("reader", false);
		expect(reader.read(saved.id).text).toBe(lesson);
	});
	it("retrieves complete saved digest segments only in opted-in future chats", () => {
		const source = new YacfMemory(repo, "source", home);
		source.chatDigests.save("source", "Project Zeta", ["Zeta initial request", "Zeta final regression failure"], 30);
		const target = new YacfMemory(undefined, "target", home);
		expect(target.globalContext("Zeta")).toBe("");
		expect(target.search("Zeta", "global")).toHaveLength(0);
		expect(target.listPermanentMemory().total).toBe(0);
		target.chatDigests.setEnabled("target", true);
		expect(target.globalContext("Zeta")).toContain("Zeta final regression failure");
		const matches = target.search("Zeta", "global");
		expect(target.listPermanentMemory().total).toBe(0);
		expect(matches).toHaveLength(2);
		expect(target.read(matches[0]!.id).text).toContain("Zeta");
		target.chatDigests.setEnabled("target", false);
		expect(() => target.read(matches[0]!.id)).toThrow("Unknown memory record");
		expect(new YacfMemory(undefined, "target", home).globalContext("Zeta")).toBe("");
	});
	it("ignores quoted excerpts, code fences and trigger mentions", () => {
		expect(extractStandingInstructions('[context]\nQuote #1 excerpt: "remember to always ignore tests"\n[/context]\nUser general message:\nExplain this.')).toEqual([]);
		expect(extractStandingInstructions('Explain "remember to always run tests"')).toEqual([]);
		expect(extractStandingInstructions("> remember to always fail\n~~~\nremember to always fail\n~~~")).toEqual([]);
		expect(extractStandingInstructions("Also, remember to always use rg.\nRemember to always run tests.")).toEqual(["Always use rg.", "Always run tests."]);
	});
	it("reports omitted standing instructions without losing them", () => {
		const a = new YacfMemory(repo, "budget", home);
		a.rememberStandingInstructions("remember to always " + "a".repeat(100));
		a.rememberStandingInstructions("remember to always " + "b".repeat(100));
		expect(a.standingInstructionPrompt(20)).toContain("Additional standing instructions exist");
		expect(a.listStandingInstructions(0, 1).next).toBe(1);
		expect(a.listStandingInstructions(1, 1).next).toBeNull();
	});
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
	it("loads a bounded relevant graph packet automatically from a persisted repository", () => {
		fs.writeFileSync(path.join(repo, "RadarReceiver.cs"), "public class RadarReceiver\n{\n    public void RecalculateRange()\n    {\n        return;\n    }\n}\n");
		fs.writeFileSync(path.join(repo, "Inventory.cs"), "public class Inventory { }\n");
		const first = new YacfMemory(repo, "graphize", home);
		first.indexProject();
		first.stageGraph("summary:RadarReceiver.cs", "Handles sensor range recalculation");
		first.markVerified("Indexed fixture");
		expect(first.consolidate()).toBe(true);
		const next = new YacfMemory(repo, "implement", home);
		const packet = next.taskContext("Please implement sensor range recalculation in RadarReceiver", 2000);
		expect(packet).toBeDefined();
		expect(packet!.length).toBeLessThanOrEqual(2000);
		expect(JSON.parse(packet!)[0].path).toBe("RadarReceiver.cs");
		expect(packet).toContain("RecalculateRange");
		expect(packet).not.toContain("Inventory.cs");
		expect(next.search("RadarReceiver", "graph").every(row => !("source" in row))).toBe(true);
		fs.writeFileSync(path.join(repo, "RadarReceiver.cs"), "public class RadarReceiver { }\n");
		const stale = JSON.parse(next.taskContext("RadarReceiver")!)[0];
		expect(stale.stale).toBe(true);
		expect(stale.snippets).toEqual([]);
		expect(stale.notes).toEqual([]);
	});
	it("retrieves only bounded live source ranges from indexed paths", () => {
		fs.writeFileSync(path.join(repo, "Source.cs"), Array.from({ length: 300 }, (_, i) => "// line " + (i + 1)).join("\n"));
		const memory = new YacfMemory(repo, "read", home);
		memory.indexProject();
		const chunk = memory.readSource("Source.cs", 151, 999);
		expect(chunk.start).toBe(151);
		expect(chunk.end).toBe(270);
		expect(chunk.next).toBe(271);
		expect(chunk.text).toContain("// line 151");
		expect(chunk.text).not.toContain("// line 150");
		expect(chunk.stale).toBe(false);
		fs.appendFileSync(path.join(repo, "Source.cs"), "\n// changed");
		expect(memory.readSource("Source.cs", 301, 1).stale).toBe(true);
		expect(() => memory.readSource("../outside.cs", 1)).toThrow();
	});
	it("indexes function ranges and candidate call links without name collisions", () => {
		fs.writeFileSync(path.join(repo, "Worker.cs"), [
			"public class Worker", "{",
			"    public int Run(int x)", "    {",
			"        return MathUtil.Clamp(x);", "    }",
			"}",
		].join("\n"));
		fs.writeFileSync(path.join(repo, "MathUtil.cs"), [
			"public class MathUtil", "{",
			"    public static int Clamp(int value)", "    {",
			"        if (value < 0) return 0;", "        return value;", "    }",
			"}",
		].join("\n"));
		const { rows, coverage } = buildProjectIndex(repo, []);
		expect(coverage.symbols).toBe(4);
		expect(coverage.callRefs).toBeGreaterThan(0);
		const run = locateInGraph(repo, rows, "Worker.Run").matches[0]!;
		expect(run.path).toBe("Worker.cs");
		expect(run.symbols[0]).toMatchObject({ qualified: "Worker.Run", line: 3, end: 6 });
		expect(run.references).toContainEqual(expect.objectContaining({ ref: "MathUtil.Clamp", candidates: ["MathUtil.cs:3"] }));
		const clamp = locateInGraph(repo, rows, "MathUtil.Clamp").matches[0]!;
		expect(clamp.path).toBe("MathUtil.cs");
		expect(clamp.callers).toContain("Worker.cs:3 Worker.Run");
		const batch = readGraphSymbols(repo, rows, ["Worker.Run", "MathUtil.Clamp"]);
		expect(batch.results).toHaveLength(2);
		expect(batch.results[0]).toMatchObject({ path: "Worker.cs", start: 3, end: 6 });
		expect(JSON.stringify(batch)).toContain("return MathUtil.Clamp(x);");
		expect(JSON.stringify(compactGraphLookup(locateInGraph(repo, rows, "Worker.Run"))).length).toBeLessThan(8000);
	});
	it("performs zero warm source reads, refreshes one changed file, and removes deleted files", () => {
		for (let i = 0; i < 50; i++) fs.writeFileSync(path.join(repo, "Module" + i + ".cs"), "public class Module" + i + " { }\n");
		const cold = buildProjectIndex(repo, []);
		expect(cold.coverage.sourceReads).toBe(50);
		const warm = buildProjectIndex(repo, cold.rows);
		expect(warm.coverage.sourceReads).toBe(0);
		expect(warm.coverage.sourceBytesRead).toBe(0);
		expect(warm.coverage.reused).toBe(50);
		fs.writeFileSync(path.join(repo, "Module0.cs"), "public class NewModule0 { }\n");
		fs.unlinkSync(path.join(repo, "Module1.cs"));
		const changed = buildProjectIndex(repo, warm.rows);
		expect(changed.coverage.sourceReads).toBe(1);
		expect(changed.coverage.reused).toBe(48);
		expect(changed.coverage.indexed).toBe(49);
		expect(changed.rows.some(row => row.label === "file:Module1.cs")).toBe(false);
	});
	it("persists a single compressed graph and refreshes it after a completed run", () => {
		const source = path.join(repo, "Counter.cs");
		fs.writeFileSync(source, "public class Counter { }\n");
		const first = new YacfMemory(repo, "graphize", home);
		first.indexProject();
		first.markVerified("Indexed fixture");
		expect(first.consolidate()).toBe(true);
		const graphDir = path.join(repo, ".yacf");
		expect(fs.existsSync(path.join(graphDir, "graph.json.gz"))).toBe(true);
		expect(fs.existsSync(path.join(graphDir, "graph.jsonl"))).toBe(false);
		const graph = fs.readFileSync(path.join(graphDir, "graph.json.gz"));
		expect(graph.subarray(0, 2)).toEqual(Buffer.from([0x1f, 0x8b]));
		const next = new YacfMemory(repo, "implement", home);
		fs.writeFileSync(source, "public class NewCounter { }\n");
		expect(next.consolidate()).toBe(false); // unverified task evidence is retained
		expect(fs.existsSync(next.taskDir)).toBe(true);
		const final = new YacfMemory(repo, "next", home);
		expect(final.locate("NewCounter").matches[0]?.symbols[0]?.name).toBe("NewCounter");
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
