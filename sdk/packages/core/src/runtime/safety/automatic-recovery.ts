import { createHash } from "node:crypto";
import type { ConsecutiveMistakeLimitContext } from "@rimeforge/shared";
import type { PermanentMemory } from "../../extensions/context/yacf-permanent-memory";
import { toolCallSignature } from "./loop-detection";

const label = "runtime automatic recovery";
const lessons = {
	orphanOption: "Each run_commands array entry is a complete executable command. Keep flags such as --timeout 15 attached to the executable; never run an orphan option. If a batch already partially succeeded, use its successful results rather than repeating completed operations.",
	invalidCommands:
		'When run_commands rejects invalid input, inspect its current schema and submit one complete shell command in {"commands":["..."]}. Do not repeat malformed arguments; use an appropriate file/search tool if shell execution is unnecessary.',
	invalid:
		"When a tool rejects invalid input, inspect its current schema, reduce the request to one minimal valid operation and use a different approved tool if necessary. Do not repeat identical invalid calls.",
	loop: "Repeated identical tool calls without progress are not evidence of success. Inspect prior results and change the strategy, using a smaller operation or independent verification.",
	failed:
		"After repeated tool failures, diagnose the observed error, verify prerequisites and partial side effects, then use a materially different permitted approach rather than retrying blindly.",
} as const;
type Lesson = keyof typeof lessons;
const recoveryLabels: Record<Lesson, string> = {
	orphanOption: "orphan command option",
	invalidCommands: "command arguments",
	invalid: "tool arguments",
	loop: "repeated calls",
	failed: "execution failures",
};
function classify(context: ConsecutiveMistakeLimitContext): Lesson {
	const details = context.details ?? "";
	if (/orphan command-line option/i.test(details)) return "orphanOption";
	if (
		/invalid (?:tool )?input|invalid argument|bad arguments|validation error|schema mismatch/i.test(
			details,
		) ||
		context.reason === "invalid_tool_call"
	)
		return /\[run_commands\]/i.test(details) ? "invalidCommands" : "invalid";
	return /consecutive identical calls|repeated tool calls/i.test(details)
		? "loop"
		: "failed";
}

export class AutomaticRecovery {
	private attempts = new Map<Lesson, number>();
	private successfulOperations = new Set<string>();
	private invalidCalls = new Map<string, number>();
	private key(name: string, input: unknown) {
		return createHash("sha256")
			.update(JSON.stringify([name, toolCallSignature(name, input)]))
			.digest("hex");
	}
	reset() {
		this.attempts.clear();
		this.successfulOperations.clear();
		this.invalidCalls.clear();
	}
	noteInvalid(name: string, input: unknown, error: string) {
		if (
			!/invalid (?:tool )?input|invalid argument|bad arguments|validation error|schema mismatch/i.test(
				error,
			)
		)
			return;
		const key = this.key(name, input);
		// Keep only bounded hashes in memory, never tool inputs or error payloads.
		if (!this.invalidCalls.has(key) && this.invalidCalls.size >= 128)
			this.invalidCalls.delete(this.invalidCalls.keys().next().value!);
		this.invalidCalls.set(key, (this.invalidCalls.get(key) ?? 0) + 1);
	}
	blocked(name: string, input: unknown) {
		return (this.invalidCalls.get(this.key(name, input)) ?? 0) >= 2;
	}
	/** A repeated successful read must not repeatedly reset a failing mixed turn. */
	noteProgress(name: string, input: unknown): boolean {
		const key = this.key(name, input);
		if (this.successfulOperations.has(key) || this.successfulOperations.size >= 4096) return false;
		this.successfulOperations.add(key);
		return true;
	}
	recover(
		context: ConsecutiveMistakeLimitContext,
		memory?: PermanentMemory,
	): string | undefined {
		if (context.reason === "api_error") return;
		const kind = classify(context);
		const attempt = (this.attempts.get(kind) ?? 0) + 1;
		if (attempt > 2) return;
		this.attempts.set(kind, attempt);
		let saved = false;
		try {
			if (memory) {
				memory.save(
					"lesson",
					lessons[kind],
					label,
					"failure",
					"Runtime observed repeated tool failures; alternative not yet verified.",
				);
				saved = true;
			}
		} catch {
			/* Disk failure must not stop recovery. */
		}
		return [
			`RimeForge automatic recovery ${attempt}/2 (${recoveryLabels[kind]}): stop the failing approach, not the task.`,
			lessons[kind],
			"Preserve the original objective and completed work. Inspect existing tool results and current tool schemas; check partial changes before retrying. Choose a different permitted strategy, execute its smallest useful step and verify the result. Do not bypass approvals or declare completion without evidence.",
			saved
				? "A generalized failure lesson was saved to permanent memory."
				: "Permanent memory save was unavailable; continue recovery anyway.",
		].join("\n");
	}
}

/** Only runtime-authored, allowlisted generic lessons, never other chats or tool payloads. */
export function automaticRecoveryMemory(memory: PermanentMemory): string {
	const learned = memory
		.list()
		.filter(
			(row) =>
				row.category === "lesson" &&
				row.label === label &&
				Object.values(lessons).some((text) => text === row.text),
		);
	return [...new Set(learned.map((row) => row.text))].join("\n");
}
