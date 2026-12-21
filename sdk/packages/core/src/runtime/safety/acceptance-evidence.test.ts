import { describe, expect, it } from "vitest";
import { AcceptanceEvidence } from "./acceptance-evidence";

const draft = "Implement a feature\n\n[RimeForge AC v1: thorough]\nAC-01: normal input\nAC-02: invalid input\n[End RimeForge AC]";
const passed = "AC-01: PASS — go test ./... returned success\nAC-02: UNVERIFIED — needs device";
const result = (query: string, success = true, output = "ok") => ({ output: [{ query, success, result: output }] });
function shell(gate: AcceptanceEvidence, query: string, success = true, output = "ok") {
	gate.beforeTool("run_commands", "test");
	gate.afterTool("run_commands", "test", result(query, success, output));
}
describe("acceptance evidence gate", () => {
	it("does not activate for ordinary drafts", () => {
		expect(AcceptanceEvidence.fromDraft("Fix a bug")).toBeUndefined();
	});
	it("rejects unsupported PASS and missing criteria, permits explicit unverified reports", () => {
		const gate = AcceptanceEvidence.fromDraft(draft)!;
		expect(gate.guard("Everything works")).toContain("Missing verdict");
		expect(gate.guard(passed)).toContain("Unsupported PASS");
		expect(gate.guard("AC-01: UNVERIFIED — no runtime\nAC-02: FAIL — invalid input crashes")).toBeUndefined();
	});
	it("requires a fresh observed test and an exact command citation", () => {
		const gate = AcceptanceEvidence.fromDraft(draft)!;
		shell(gate, "go test ./...");
		expect(gate.guard(passed)).toBeUndefined();
		expect(gate.guard(passed.replace("go test ./...", "npm test"))).toContain("Unsupported PASS");
		shell(gate, "git status");
		expect(gate.guard(passed)).toBeUndefined();
		gate.beforeTool("edit_file", "write");
		gate.afterTool("edit_file", "write", { output: "edited" });
		expect(gate.guard(passed)).toContain("Unsupported PASS");
	});
	it("recognizes an observed project end-to-end test script", () => {
		const gate = AcceptanceEvidence.fromDraft(draft)!;
		shell(gate, "bun run e2e:login");
		expect(gate.guard(passed.replace("go test ./...", "bun run e2e:login"))).toBeUndefined();
	});
	it("rejects failure, detached output, no tests, and success claims from echo", () => {
		const gate = AcceptanceEvidence.fromDraft(draft)!;
		for (const [command, ok, output] of [
			["go test ./...", false, "failed"],
			["go test ./...", true, "partial output; still running"],
			["go test ./...", true, "No tests found"],
			["echo go test ./...", true, "success"],
			["go test ./... || true", true, "failed"],
		] as const) {
			shell(gate, command, ok, output);
			expect(gate.guard(passed)).toContain("Unsupported PASS");
		}
	});
	it("does not count a test that overlapped a file edit", () => {
		const gate = AcceptanceEvidence.fromDraft(draft)!;
		gate.beforeTool("run_commands", "test");
		gate.beforeTool("apply_patch", "edit");
		gate.afterTool("apply_patch", "edit", { output: "updated" });
		gate.afterTool("run_commands", "test", result("go test ./..."));
		expect(gate.guard(passed)).toContain("Unsupported PASS");
	});
});
