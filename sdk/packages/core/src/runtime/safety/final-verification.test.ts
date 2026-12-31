import fs from "node:fs";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FinalVerification } from "./final-verification";

function edit(gate: FinalVerification, file = "main.go") {
	gate.beforeTool("editor", "edit", { path: file });
	gate.afterTool("editor", "edit", { output: { success: true } });
}
function command(
	gate: FinalVerification,
	query: string,
	success: boolean,
	result = "",
) {
	gate.beforeTool("run_commands", "cmd", { commands: [query] });
	gate.afterTool("run_commands", "cmd", {
		output: [{ query, success, result }],
	});
}
describe("default final verification", () => {
	it("allows read-only work, but rejects a claimed build after an editor change", () => {
		const gate = new FinalVerification();
		command(gate, "git status", true);
		expect(gate.guard("Explained")).toBeUndefined();
		edit(gate);
		expect(gate.guard("go build ./... passed")).toContain(
			"Missing verification: go",
		);
		command(gate, "go build ./...", false, "syntax error");
		expect(gate.guard("go build ./... passed")).toContain("(none)");
		command(gate, "go test ./...", true, "ok project 0.1s");
		expect(gate.guard("go test ./... passed")).toContain("go:build");
		command(gate, "go build ./...", true);
		expect(
			gate.guard("go test ./... and go build ./... passed"),
		).toBeUndefined();
	});
	it("rejects detached, missing exit, trivial output, wrong-language checks and stale evidence", () => {
		const gate = new FinalVerification();
		edit(gate);
		command(gate, "go build ./...", true, "exit code unavailable");
		command(gate, "go test ./...", true, "partial output; still running");
		command(gate, "echo go build ./...", true, "go build ./...");
		command(gate, "npm test", true, "ok");
		expect(gate.guard("go build ./... passed")).toContain(
			"Missing verification: go",
		);
		command(gate, "go build ./...", true);
		expect(gate.guard("go build ./... passed; npm test passed")).toContain(
			"go:test",
		);
		command(gate, "go test ./...", true, "ok project");
		expect(
			gate.guard(
				"go build ./... passed; npm test passed; go test ./... passed",
			),
		).toBeUndefined();
		edit(gate);
		expect(gate.guard("go build ./... passed")).toContain("(none)");
	});
	it("disallows testing concurrently with an edit and mixed shell batches", () => {
		const gate = new FinalVerification();
		edit(gate);
		gate.beforeTool("run_commands", "check", { commands: ["go build ./..."] });
		edit(gate);
		gate.afterTool("run_commands", "check", {
			output: [{ query: "go build ./...", success: true, result: "" }],
		});
		expect(gate.guard("go build ./...")).toContain("(none)");
		gate.beforeTool("run_commands", "mixed", {
			commands: ["python generate.py", "go build ./..."],
		});
		gate.afterTool("run_commands", "mixed", {
			output: [
				{ query: "python generate.py", success: true, result: "" },
				{ query: "go build ./...", success: true, result: "" },
			],
		});
		expect(gate.guard("go build ./...")).toContain("(none)");
	});
	it("requires actual Unity log and rejects compiler errors even on exit zero", () => {
		const root = fs.mkdtempSync(path.join(os.tmpdir(), "rf-unity-"));
		try {
			fs.mkdirSync(path.join(root, "ProjectSettings"));
			fs.writeFileSync(
				path.join(root, "ProjectSettings", "ProjectVersion.txt"),
				"m_EditorVersion: 6000.0",
			);
			const gate = new FinalVerification(root);
			edit(gate, "Assets/Bad.cs");
			command(gate, "dotnet build", true);
			expect(gate.guard("dotnet build passed")).toContain(
				"Missing verification: unity",
			);
			const cmd = "Unity -batchmode -projectPath . -logFile - -quit";
			command(
				gate,
				cmd,
				true,
				"Assets/Bad.cs(1,2): error CS1002: ; expected\nExiting batchmode successfully",
			);
			expect(gate.guard(cmd)).toContain("Missing verification: unity");
			command(
				gate,
				cmd,
				true,
				"Script compilation finished\nExiting batchmode successfully",
			);
			expect(gate.guard(cmd + " and dotnet build")).toBeUndefined();
		} finally {
			fs.rmSync(root, { recursive: true, force: true });
		}
	});
	it.skipIf(spawnSync("go", ["version"], { encoding: "utf8" }).status !== 0)(
		"rejects a real Go compiler failure, then accepts a real build and test",
		() => {
			const root = fs.mkdtempSync(
				path.join(os.tmpdir(), "rf-go-verification-"),
			);
			try {
				fs.writeFileSync(
					path.join(root, "go.mod"),
					"module example.test/check\n\ngo 1.18\n",
				);
				fs.writeFileSync(
					path.join(root, "main.go"),
					"package main\nfunc main() { invalid syntax }\n",
				);
				const gate = new FinalVerification(root);
				edit(gate);
				const run = (args: string[]) => {
					const result = spawnSync("go", args, {
						cwd: root,
						encoding: "utf8",
						timeout: 45000,
						env: { ...process.env, GOTOOLCHAIN: "local", GOPROXY: "off" },
					});
					command(
						gate,
						"go " + args.join(" "),
						result.status === 0,
						(result.stdout ?? "") + (result.stderr ?? ""),
					);
					return result.status;
				};
				expect(run(["build", "./..."])).not.toBe(0);
				expect(gate.guard("go build ./... compiled successfully")).toContain(
					"Missing verification",
				);
				fs.writeFileSync(
					path.join(root, "main.go"),
					"package main\nfunc main() {}\n",
				);
				fs.writeFileSync(
					path.join(root, "main_test.go"),
					'package main\nimport "testing"\nfunc TestSmoke(t *testing.T) { main() }\n',
				);
				edit(gate);
				expect(run(["build", "./..."])).toBe(0);
				expect(run(["test", "./..."])).toBe(0);
				expect(
					gate.guard("go build ./... and go test ./... passed"),
				).toBeUndefined();
			} finally {
				fs.rmSync(root, { recursive: true, force: true });
			}
		},
		100000,
	);

	it("fails closed after a bounded number of repeated false completion attempts", () => {
		const gate = new FinalVerification();
		edit(gate);
		for (let i = 0; i < 4; i++)
			expect(gate.guard("compiled successfully")).toContain(
				"Missing verification",
			);
		expect(() => gate.guard("compiled successfully")).toThrow("UNVERIFIED");
		gate.beginContinuation();
		command(gate, "go build ./...", true);
		expect(gate.guard("go build ./... passed")).toBeUndefined();
	});
});
