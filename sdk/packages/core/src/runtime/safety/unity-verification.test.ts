import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createShellTool } from "../../extensions/tools/definitions";
import { FinalVerification } from "./final-verification";
import { inspectUnityLog, UNITY_VERIFY_COMMAND, verifyUnityProject } from "./unity-verification";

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
	it("reports an open editor without touching its lock", async () => {
		const root = project();
		fs.mkdirSync(path.join(root, "Temp"));
		const lock = path.join(root, "Temp", "UnityLockfile");
		fs.writeFileSync(lock, "editor");
		expect(await verifyUnityProject(root)).toContain("locked by an open editor");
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
		gate.afterTool("run_commands", "locked", { output: await tool.execute(input, context) });
		expect(gate.guard("done")).toContain("locked by an open editor");
		expect(() => gate.guard("done")).toThrow("locked by an open editor");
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
