import { createHash } from "node:crypto";
import type { ConsecutiveMistakeLimitContext } from "@rimeforge/shared";
import type { PermanentMemory } from "../../extensions/context/yacf-permanent-memory";
import { toolCallSignature } from "./loop-detection";

const label = "runtime automatic recovery";
const lessons = {
	invalidCommands:
		'When run_commands rejects invalid input, inspect its current schema and submit one complete shell command in {"commands":["..."]}. Do not repeat malformed arguments; use an appropriate file/search tool if shell execution is unnecessary.',
	invalid:
		"When a tool rejects invalid input, inspect its current schema, reduce the request to one minimal valid operation and use a different approved tool if necessary. Do not repeat identical invalid calls.",
	loop: "Repeated identical tool calls without progress are not evidence of success. Inspect prior results and change the strategy, using a smaller operation or independent verification.",
	failed:
		"After repeated tool failures, diagnose the observed error, verify prerequisites and partial side effects, then use a materially different permitted approach rather than retrying blindly.",
} as const;
type Lesson = keyof typeof lessons;
function classify(context: ConsecutiveMistakeLimitContext): Lesson {
	const details = context.details ?? "";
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
	private attempts = 0;
	private productiveTurns = 0;
	private invalidCalls = new Map<string, number>();
	private key(name: string, input: unknown) {
		return createHash("sha256")
			.update(JSON.stringify([name, toolCallSignature(input)]))
			.digest("hex");
	}
	reset() {
		this.attempts = 0;
		this.productiveTurns = 0;
		this.invalidCalls.clear();
	}
	// A new failure episode can recover again after sustained verified tool progress.
	progress(productive: boolean) {
		this.productiveTurns = productive ? this.productiveTurns + 1 : 0;
		if (this.productiveTurns >= 3) this.attempts = 0;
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
	recover(
		context: ConsecutiveMistakeLimitContext,
		memory?: PermanentMemory,
	): string | undefined {
		if (context.reason === "api_error" || this.attempts >= 2) return;
		this.attempts++;
		const kind = classify(context);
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
			`RimeForge automatic recovery ${this.attempts}/2: stop the failing approach, not the task.`,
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
