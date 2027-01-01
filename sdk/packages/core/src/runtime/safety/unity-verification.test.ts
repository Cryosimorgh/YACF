import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createShellTool } from "../../extensions/tools/definitions";
import { FinalVerification } from "./final-verification";
import { inspectUnityLog, UNITY_VERIFY_COMMAND, verifyUnityProject } from "./unity-verification";
import { BRIDGE_RELATIVE_DIR, classifyEditorProcesses, verifyLiveUnity } from "./unity-live-verification";

const roots: string[] = [];
function project() {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "rf-unity-test-"));
	roots.push(root);
	fs.mkdirSync(path.join(root, "ProjectSettings"));
	fs.writeFileSync(path.join(root, "ProjectSettings", "ProjectVersion.txt"), "m_EditorVersion: 6000.0.1f1\n");
	return root;
}
afterEach(() => {
	vi.unstubAllEnvs();
	for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});
describe("Unity final verification", () => {
	it("rejects zero-exit errors and absent completion evidence", () => {
		expect(inspectUnityLog("error CS1002\nExiting batchmode successfully", 0)).toContain("errors");
		expect(inspectUnityLog("unrelated log", 0)).toContain("did not contain");
		expect(inspectUnityLog("Exiting batchmode successfully", 1)).toContain("code 1");
		expect(inspectUnityLog("*** Tundra build success", 0)).toBeUndefined();
	});
	it("uses the running editor without touching its lock", async () => {
		const root = project();
		fs.mkdirSync(path.join(root, "Temp"));
		const lock = path.join(root, "Temp", "UnityLockfile");
		fs.writeFileSync(lock, "editor");
		const live = vi.fn(async () => ({ status: "passed" as const, detail: "Running editor compiled 3 assemblies." }));
		expect(await verifyUnityProject(root, undefined, {}, { probe: async () => "open", live })).toContain("PASSED");
		expect(live).toHaveBeenCalledTimes(1);
		expect(fs.readFileSync(lock, "utf8")).toBe("editor");
	});
	it.skipIf(process.platform === "win32")("runs through the actual shell tool, waits for process, rejects an error hidden in the middle of a long log, then verifies a fresh clean compile", async () => {
		const root = project();
		const exe = path.join(root, "Unity");
		const writeEditor = (log: string) => {
			fs.writeFileSync(exe, "#!/usr/bin/env node\nconst fs = require('node:fs'); const args=process.argv.slice(2); setTimeout(()=>fs.writeFileSync(args[args.indexOf('-logFile')+1], " + JSON.stringify(log) + "), 80);\n", { mode: 0o700 });
		};
		writeEditor("x".repeat(60_000) + "\nAssets/Test.cs(1,1): error CS1002\n" + "y".repeat(60_000) + "\nExiting batchmode successfully");
		vi.stubEnv("UNITY_EDITOR_PATH", exe);
		const executor = vi.fn(async () => "never called");
		const tool = createShellTool(executor, { cwd: root, bashTimeoutMs: 5 });
		const input = { commands: [UNITY_VERIFY_COMMAND] };
		const context = { agentId: "test", conversationId: "test", iteration: 1 };
		const gate = new FinalVerification(root);
		gate.beforeTool("editor", "edit", { path: "Assets/Test.cs" });
		gate.afterTool("editor", "edit", { output: {} });
		gate.beforeTool("run_commands", "bad", input);
		const bad = await tool.execute(input, context);
		expect(bad[0]).toMatchObject({ success: false, result: expect.stringContaining("CS1002") });
		gate.afterTool("run_commands", "bad", { output: bad });
		expect(gate.guard("compiled successfully")).toContain("Actual Unity blocker");
		gate.beforeTool("editor", "fix", { path: "Assets/Test.cs" });
		gate.afterTool("editor", "fix", { output: {} });
		writeEditor("*** Tundra build success\nExiting batchmode successfully");
		gate.beforeTool("run_commands", "good", input);
		const good = await tool.execute(input, context);
		expect(good[0]).toMatchObject({ success: true, result: expect.stringContaining("fresh complete editor log") });
		gate.afterTool("run_commands", "good", { output: good });
		expect(gate.guard(UNITY_VERIFY_COMMAND + " passed")).toBeUndefined();
		expect(executor).not.toHaveBeenCalled();
	});
	it("does not run verification concurrently with a second command and surfaces the exact environmental blocker", async () => {
		const root = project();
		fs.mkdirSync(path.join(root, "Temp"));
		fs.writeFileSync(path.join(root, "Temp", "UnityLockfile"), "editor");
		const execute = vi.fn(async () => "ok");
		const tool = createShellTool(execute, { cwd: root });
		const context = { agentId: "test", conversationId: "test", iteration: 1 };
		await expect(tool.execute({ commands: [UNITY_VERIFY_COMMAND, "git status"] }, context)).rejects.toThrow("alone");
		expect(execute).not.toHaveBeenCalled();
		const gate = new FinalVerification(root);
		gate.beforeTool("editor", "edit", { path: "Assets/Test.cs" });
		gate.afterTool("editor", "edit", { output: {} });
		const input = { commands: [UNITY_VERIFY_COMMAND] };
		gate.beforeTool("run_commands", "locked", input);
		const failed = await verifyUnityProject(root, undefined, {}, { probe: async () => "open", live: async () => ({ status: "failed", detail: "Editor bridge installed but did not respond. Refresh once." }) });
		gate.afterTool("run_commands", "locked", { output: [{ query: UNITY_VERIFY_COMMAND, success: false, result: failed }] });
		expect(gate.guard("done")).toContain("bridge installed but did not respond");
		expect(() => gate.guard("done")).toThrow("bridge installed but did not respond");
	});
	it("distinguishes a stale lock from the correct running editor", () => {
		const root = project();
		expect(classifyEditorProcesses(root, [], true)).toBe("closed");
		expect(classifyEditorProcesses(root, [{name: "Unity Hub", command: "Unity Hub"}], true)).toBe("closed");
		expect(classifyEditorProcesses(root, [{ name: "Unity.exe", command: 'Unity.exe -projectPath "' + root + '"' }], true)).toBe("open");
		expect(classifyEditorProcesses(root, [{ name: "Unity.exe", command: "Unity.exe -projectPath /another/project" }], true)).toBe("closed");
		expect(classifyEditorProcesses(root, [{ name: "Unity.exe" }], true)).toBe("unknown");
	});
	it.skipIf(process.platform === "win32")("ignores a stale lock, starts a batch editor, and falls back once if the live editor closes", async () => {
		const root = project();
		fs.mkdirSync(path.join(root, "Temp"));
		fs.writeFileSync(path.join(root, "Temp", "UnityLockfile"), "stale");
		const exe = path.join(root, "Unity");
		fs.writeFileSync(exe, "#!/usr/bin/env node\nconst fs = require('node:fs'); const args=process.argv.slice(2); fs.writeFileSync(args[args.indexOf('-logFile')+1], '*** Tundra build success\\nExiting batchmode successfully');", { mode: 0o700 });
		const env = { ...process.env, UNITY_EDITOR_PATH: exe };
		expect(await verifyUnityProject(root, undefined, env, { probe: async () => "closed" })).toContain("PASSED");
		const live = vi.fn(async () => ({ status: "closed" as const, detail: "editor exited" }));
		expect(await verifyUnityProject(root, undefined, env, { probe: async () => "open", live })).toContain("PASSED");
		expect(live).toHaveBeenCalledTimes(1);
		expect(fs.readFileSync(path.join(root, "Temp", "UnityLockfile"), "utf8")).toBe("stale");
	});
	it.each([
		{ status: "passed", assemblies: 4, errors: 0, diagnostics: [], expected: "passed" },
		{ status: "passed", assemblies: 0, errors: 0, diagnostics: [], expected: "failed" },
		{ status: "failed", assemblies: 2, errors: 1, diagnostics: ["Assets/Test.cs: error CS1002"], expected: "failed" },
	])("consumes only the fresh live request: $status/$assemblies/$errors", async ({expected, ...reply}) => {
		const root = project();
		const dir = path.join(root, "Library", "RimeForgeVerification");
		fs.mkdirSync(dir, {recursive:true});
		fs.writeFileSync(path.join(dir, "old.result"), JSON.stringify({ status: "passed", errors: 0, assemblies: 88 }));
		let received = "";
		const editor = setInterval(() => {
			const req = fs.readdirSync(dir).find(file => file.endsWith(".request"));
			if (!req || received) return;
			received = req.slice(0, -8);
			fs.writeFileSync(path.join(dir, received + ".ack"), "");
			const result = path.join(dir, received + ".result");
			fs.writeFileSync(result + ".tmp", JSON.stringify({ ...reply, nonce: received, protocol: 1 }));
			fs.renameSync(result + ".tmp", result);
		}, 5);
		try {
			const result = await verifyLiveUnity(root, { probe: async () => "open", timeoutMs: 500, pollMs: 5 });
			expect(result.status).toBe(expected);
			expect(received).toMatch(/^[a-f0-9]{32}$/);
			expect(fs.existsSync(path.join(root, BRIDGE_RELATIVE_DIR, "CompileBridge.cs"))).toBe(true);
			expect(fs.existsSync(path.join(dir, received + ".request"))).toBe(false);
			expect(fs.existsSync(path.join(dir, "old.result"))).toBe(true);
			if (reply.errors) expect(result.detail).toContain("CS1002");
		} finally { clearInterval(editor); }
	});
	it("rejects a mismatched nonce and exits Play Mode only on user action", async () => {
		const root = project();
		const dir = path.join(root, "Library", "RimeForgeVerification");
		fs.mkdirSync(dir, {recursive:true});
		let seen = "";
		const timer = setInterval(() => {
			const request = fs.readdirSync(dir).find(file => file.endsWith(".request"));
			if (!request || seen === request) return;
			seen = request;
			const nonce = request.slice(0,-8);
			fs.writeFileSync(path.join(dir, nonce + ".result"), JSON.stringify({nonce:"wrong", protocol:1, status:"passed", errors:0, assemblies:9}));
		}, 5);
		try {
			expect((await verifyLiveUnity(root, {probe: async () => "open", timeoutMs: 500, pollMs: 5})).detail).toContain("mismatched");
		} finally { clearInterval(timer); }
		const playing = setInterval(() => fs.writeFileSync(path.join(dir,"heartbeat"), "playing"), 5);
		try {
			const result = await verifyLiveUnity(root, {probe: async () => "open", timeoutMs: 500, pollMs: 5});
			expect(result.status).toBe("failed");
			expect(result.detail).toContain("will not stop your running game");
		} finally { clearInterval(playing); }
	});
	it("cancels a live request without removing the editor lock or leaving a live request", async () => {
		const root = project();
		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), 25);
		try {
			await expect(verifyLiveUnity(root, {probe: async () => "open", signal: controller.signal, timeoutMs: 500, pollMs: 5})).rejects.toThrow();
			expect(fs.readdirSync(path.join(root,"Library","RimeForgeVerification")).some(file => file.endsWith(".request"))).toBe(false);
		} finally { clearTimeout(timer); }
	});
	it("times out without inventing a result and does not overwrite existing bridge code", async () => {
		const root = project();
		const reply = await verifyLiveUnity(root, { probe: async () => "open", timeoutMs: 30, pollMs: 5 });
		expect(reply.status).toBe("failed");
		expect(reply.detail).toContain("did not respond");
		const source = path.join(root, BRIDGE_RELATIVE_DIR, "CompileBridge.cs");
		fs.writeFileSync(source, "user source");
		expect((await verifyLiveUnity(root, {probe: async () => "open", timeoutMs: 30})).detail).toContain("refusing to overwrite");
		expect(fs.readFileSync(source, "utf8")).toBe("user source");
	});
	it("recognizes a Windows PowerShell Unity call and retains evidence after a read-only command", () => {
		const gate = new FinalVerification(project());
		gate.beforeTool("editor", "edit", { path: "Assets/Test.cs" });
		gate.afterTool("editor", "edit", { output: {} });
		const query = "& 'C:\\Program Files\\Unity\\Hub\\Editor\\6000.0.1f1\\Editor\\Unity.exe' -batchmode -projectPath . -logFile - -quit";
		gate.beforeTool("run_commands", "run", { commands: [query] });
		gate.afterTool("run_commands", "run", { output: [{ query, success: true, result: "Exiting batchmode successfully" }] });
		gate.beforeTool("run_commands", "read", { commands: ["Get-Process Unity"] });
		gate.afterTool("run_commands", "read", { output: [] });
		expect(gate.guard(query + " passed")).toBeUndefined();
	});
});
