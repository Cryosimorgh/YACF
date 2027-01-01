import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PermanentMemory } from "../../extensions/context/yacf-permanent-memory";
import {
	AutomaticRecovery,
	automaticRecoveryMemory,
} from "./automatic-recovery";

const failure = {
	iteration: 2,
	consecutiveMistakes: 2,
	maxConsecutiveMistakes: 6,
	reason: "tool_execution_failed" as const,
	details:
		'[run_commands] {"error":"✖ Invalid input", "secret":"PRIVATE_TOKEN"}',
};
describe("automatic tool recovery", () => {
	it("persists only a generalized deduplicated lesson, across process/store instances", () => {
		const home = fs.mkdtempSync(path.join(os.tmpdir(), "rimeforge-recovery-"));
		try {
			const recovery = new AutomaticRecovery();
			const memory = new PermanentMemory(home);
			expect(recovery.recover(failure, memory)).toContain(
				'{"commands":["..."]}',
			);
			expect(recovery.recover(failure, memory)).toContain("2/2");
			expect(recovery.recover(failure, memory)).toBeUndefined();
			const reopened = new PermanentMemory(home);
			expect(reopened.list()).toHaveLength(1);
			expect(reopened.list()[0]).toMatchObject({
				category: "lesson",
				outcome: "failure",
			});
			expect(JSON.stringify(reopened.list())).not.toContain("PRIVATE_TOKEN");
			expect(automaticRecoveryMemory(reopened)).toContain("run_commands");
			recovery.reset();
			expect(recovery.recover(failure, reopened)).toContain("1/2");
		} finally {
			fs.rmSync(home, { recursive: true, force: true });
		}
	});
	it("blocks identical validation failures, not corrected or transient inputs", () => {
		const recovery = new AutomaticRecovery();
		const input = { command: "pwd", other: 1 };
		recovery.noteInvalid("run_commands", input, "Invalid input");
		expect(recovery.blocked("run_commands", input)).toBe(false);
		recovery.noteInvalid("run_commands", input, "Invalid input");
		expect(recovery.blocked("run_commands", { other: 1, command: "pwd" })).toBe(
			true,
		);
		expect(recovery.blocked("run_commands", { commands: ["pwd"] })).toBe(false);
		recovery.noteInvalid("read_file", input, "timeout");
		recovery.noteInvalid("read_file", input, "timeout");
		expect(recovery.blocked("read_file", input)).toBe(false);
		recovery.reset();
		expect(recovery.blocked("run_commands", input)).toBe(false);
	});
	it("does not exhaust unrelated recovery categories or replenish repeated ones", () => {
		const recovery = new AutomaticRecovery();
		recovery.recover(failure);
		recovery.recover(failure);
		expect(recovery.recover(failure)).toBeUndefined();
		const orphan = { ...failure, details: "[run_commands] Invalid input: orphan command-line option" };
		expect(recovery.recover(orphan)).toContain("never run an orphan option");
		expect(recovery.recover(orphan)).toContain("2/2");
		expect(recovery.recover(orphan)).toBeUndefined();
		expect(recovery.recover(failure)).toBeUndefined();
	});
	it("only treats distinct operation signatures as new progress", () => {
		const recovery = new AutomaticRecovery();
		expect(recovery.noteProgress("run_commands", "unity command script eval")).toBe(true);
		expect(recovery.noteProgress("run_commands", "unity command script eval")).toBe(false);
		expect(recovery.noteProgress("run_commands", "unity command script compile")).toBe(true);
		expect(recovery.noteProgress("run_commands", "unity command script eval")).toBe(false);
	});
	it("does not retry API failures or stop on unavailable memory", () => {
		const recovery = new AutomaticRecovery();
		expect(
			recovery.recover({ ...failure, reason: "api_error" }),
		).toBeUndefined();
		expect(recovery.recover(failure)).toContain(
			"Permanent memory save was unavailable",
		);
	});
});
