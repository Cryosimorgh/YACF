// Evidence from actual runtime tool results, not assistant assertions.
import fs from "node:fs";
import path from "node:path";
import { UNITY_VERIFY_COMMAND } from "./unity-verification";
import {
	formatRunCommandQuery,
	normalizeRunCommandsInput,
} from "../../extensions/tools/helpers";

const edits =
	/^(editor|apply_patch|edit_file|write_file|write_to_file|replace_in_file|create_file|delete_file|move_file|rename_file)$/;
const shell = /^(run_commands|execute_command|bash|shell)$/;
const simple = (s: string) => !/[;&|<>\r\n`]|\$\(|\$\{|%[^%]+%/.test(s);
const readOnly =
	/^(?:git\s+(?:status|diff|log|show|rev-parse|ls-files|branch\s+--show-current|add|commit|push)\b|(?:rg|grep|cat|head|tail|ls|dir|pwd|find|wc|sed\s+-n|Get-ChildItem|Get-Content|Get-Location|Get-Process|Test-Path|Select-String|Resolve-Path|Where-Object|echo)\b)/i;
const go = /^go\s+(?:-C\s+(?:"[^"]+"|\S+)\s+)?(?:build|test)\b/i;
const unity =
	/^(?:"[^"]*[\\/]Unity(?:\.exe)?"|(?:(?:[A-Za-z]:[\\/][^\r\n]*?|\S*)[\\/])?Unity(?:\.exe)?)\s/i;
const check =
	/^(?:go\s+(?:-C\s+(?:"[^"]+"|\S+)\s+)?(?:build|test)\b|cargo\s+(?:build|check|test)\b|dotnet\s+(?:build|test)\b|(?:bun|npm|pnpm|yarn)\s+(?:run\s+)?(?:build|compile|test|typecheck|check-types|e2e)(?::[\w:-]+)?\b|(?:npx|bunx|pnpm\s+exec)\s+(?:tsc|vitest|jest|playwright\s+test)\b|(?:vitest|jest|pytest|ctest|tsc)(?:\s|$)|python(?:3)?\s+-m\s+(?:pytest|unittest|compileall|py_compile)\b|node\s+--(?:test|check)\b|(?:\.\/)?gradlew?(?:\.bat)?\s+(?:[^\n]*\s)?(?:build|assemble\w*|test|check|connected\w+|:\S+:(?:test|assemble|compile)\S*)\b|mvn\s+(?:compile|package|test|verify)\b|make(?:\s+(?:all|build|test|check))?\s*$|cmake\s+--build\b|ninja(?:\s|$))/i;
const failure =
	/(?:partial output|still (?:starting|running)|no exit code|exit code unavailable|completion (?:was )?not observed|completion could not be observed|command truncated|no tests (?:found|collected|to run)|\b0 tests? (?:run|passed|collected)\b|\ball tests (?:were )?skipped\b|\b(?:build|compilation|compile) failed\b|\berror (?:CS|TS)\d+\b|^\s*FAIL(?:\s|$)|^\s*npm ERR!|scripts have compiler errors|another Unity instance|failed to resolve project|\bfailed:\s*[1-9]\d*\b|result=["']Failed["'])/im;
type Kind = "go" | "unity" | "general";
const instruction =
	"Final verification required after workspace changes: run the project's actual build/compile and relevant tests after the final edit. Use Go build/test for Go; for Unity first use the exact run_commands command rimeforge verify-unity alone, which compiles inside a running Unity Editor via an editor-only bridge, or launches a batch compiler only when the project is closed. Never close/reopen Unity just for verification. If the live bridge needs first-time import or an environmental blocker is reported, show that specific issue rather than repeating the command. Run applicable tests separately. Use separate simple verification commands (no chained shell commands or output redirection). Do not use detached commands, fake checks, or merely claim success. Report the exact observed command and outcome; if blocked, explain the real blocker. A failed or unavailable check is NOT a successful completion.";
export const finalVerificationInstruction = instruction;

function commands(input: unknown): string[] {
	try {
		return normalizeRunCommandsInput(input).map(formatRunCommandQuery);
	} catch {
		return [];
	}
}
function unityCheck(command: string) {
	if (command.trim() === UNITY_VERIFY_COMMAND) return true;
	command = command.trim().replace(/^&\s+/, "").replace(/^'([^']+)'/, '"$1"');
	return (
		unity.test(command) &&
		/\s-batchmode\b/i.test(command) &&
		/\s-projectPath\s+/i.test(command) &&
		/\s-logFile\s+-\s*(?:$|\s-)/i.test(command) &&
		/\s-(?:quit|runTests)\b/i.test(command)
	);
}
function checkCommand(command: string) {
	return (
		simple(command.trim().replace(/^&\s+/, "")) &&
		!/(?:^|\s)(?:-n|--dry-run|--list|--listTests|-list|--help|-h|--version|--passWithNoTests|--no-run)(?:\s|=|$)/i.test(
			command,
		) &&
		(check.test(command.trim()) || unityCheck(command.trim()))
	);
}
function harmless(command: string) {
	return (
		simple(command) &&
		readOnly.test(command.trim()) &&
		!/(?:^|\s)(?:-delete|-exec|-execdir|-ok|-okdir)\b/.test(command)
	);
}
function successfulOutput(command: string, output: unknown) {
	if (typeof output !== "string" || failure.test(output)) return false;
	// Unity can return exit 0 despite script compiler errors or reuse an existing editor.
	// Require actual editor completion/compilation evidence, not an empty log.
	if (command.trim() === UNITY_VERIFY_COMMAND) return output.startsWith("[RimeForge Unity verification PASSED]");
	if (unityCheck(command))
		return !/(?:output truncated|earlier lines dropped)/i.test(output) && /(?:Exiting batchmode successfully|script compilation (?:succeeded|finished)|compilation finished|test run (?:finished|completed)|test results:|tests? passed)/i.test(
			output,
		);
	return true;
}

export class FinalVerification {
	private generation = 0;
	private dirty = false;
	private kinds = new Set<Kind>();
	private successful = new Map<string, { kind: Kind; command: string }>();
	private failures = new Map<string, Kind>();
	private requiredTests = new Set<Kind>();
	private pending = new Map<
		string,
		{ generation: number; commands: string[]; mutation: boolean }
	>();
	private denials = 0;
	private unityBlocker?: string;
	// Evidence gate (P0 fix): requirements that must each be proven by a fresh,
	// relevant test run â€” not an unrelated passing check. A requirement counts as
	// evidenced only when a test-kind verification succeeds *after* it was
	// registered, so stale evidence from before the requirement existed is
	// rejected. This closes the gap where an unrelated successful test was
	// accepted as proof for every requirement.
	private requiredEvidences: Array<{ requirement: string; testPattern?: string }> = [];
	private evidencedEvidences: Set<string> = new Set();
	// Generation counter stamped onto each requirement so we only accept evidence
	// produced after the requirement was registered.
	private evidenceGeneration: number[] = [];
	beginContinuation() {
		this.denials = 0;
		this.unityBlocker = undefined;
		this.pending.clear();
		this.evidencedEvidences.clear();
		if (this.dirty) {
			this.generation++;
			this.successful.clear();
			this.failures.clear();
		}
	}
	/**
	 * Register a requirement that must be proven by a relevant test run before
	 * the task can be declared complete. If `testPattern` is provided, only a
	 * test command matching that pattern (e.g. a specific test file or keyword)
	 * will satisfy the evidence requirement.
	 *
	 * P0 fix: prevents the evidence gate from accepting unrelated successful
	 * tests as proof for requirements they don't actually exercise.
	 */
	requireEvidence(requirement: string, testPattern?: string): void {
		this.requiredEvidences.push({ requirement, testPattern });
		this.evidenceGeneration.push(this.generation);
	}
	private rootKind: Kind;
	constructor(root?: string) {
		this.rootKind =
			root &&
			fs.existsSync(path.join(root, "ProjectSettings", "ProjectVersion.txt"))
				? "unity"
				: root && fs.existsSync(path.join(root, "go.mod"))
					? "go"
					: "general";
	}
	private invalidate(kind?: Kind) {
		this.unityBlocker = undefined;
		this.dirty = true;
		if (kind) this.kinds.add(kind);
		this.generation++;
		this.successful.clear();
		this.failures.clear();
	}
	private kindForEdit(input: unknown): Kind {
		if (this.rootKind === "unity") return "unity";
		const file =
			input && typeof input === "object" && "path" in input
				? String(input.path)
				: "";
		return /\.go$/i.test(file) || this.rootKind === "go" ? "go" : "general";
	}
	beforeTool(name: string, id: string, input: unknown) {
		if (edits.test(name)) {
			this.invalidate(this.kindForEdit(input));
			this.pending.set(id, {
				generation: this.generation,
				commands: [],
				mutation: true,
			});
		} else if (shell.test(name)) {
			const list = commands(input);
			const mutation =
				list.length > 0 &&
				list.some((command) => !checkCommand(command) && !harmless(command));
			if (mutation) this.invalidate(this.rootKind);
			this.pending.set(id, {
				generation: this.generation,
				commands: list,
				mutation,
			});
		}
	}
	afterTool(
		name: string,
		id: string,
		result: { output: unknown; isError?: boolean },
	) {
		const pending = this.pending.get(id);
		this.pending.delete(id);
		if (!pending) return;
		if (pending.mutation) {
			this.invalidate(edits.test(name) ? undefined : this.rootKind);
			return;
		}
		if (!shell.test(name) || pending.generation !== this.generation) return;
		const rows = Array.isArray(result.output) ? result.output : [];
		// Only trust the runtime's actual command + matching result, never a
		// text report, mocked stdout, preview-truncated command or mixed write batch.
		for (const command of pending.commands) {
			if (!checkCommand(command)) continue;
			const kind = unityCheck(command)
				? "unity"
				: go.test(command)
					? "go"
					: "general";
			const isTest = command.trim() !== UNITY_VERIFY_COMMAND &&
				/(?:\btest\b|\btests\b|\bpytest\b|\bunittest\b|\bvitest\b|\bjest\b|\bctest\b|\bplaywright\b|\be2e\b|\s-runTests\b|\b--test\b|\bverify\b)/i.test(
					command,
				);
			const key = kind + ":" + (isTest ? "test" : "build");
			if (isTest && this.dirty) this.requiredTests.add(kind);
			const row = rows.find(
				(row) => row && typeof row === "object" && row.query === command,
			);
			if (
				!result.isError &&
				row?.success === true &&
				!row.error &&
				successfulOutput(command, row.result)
			) {
				if (kind === "unity") this.unityBlocker = undefined;
				this.successful.set(key, { kind, command });
				this.failures.delete(key);
				// Evidence gate (P0 fix): when a test-kind check succeeds, try to
				// satisfy any pending evidence requirements registered *before* the
				// current generation. Only test-kind successes count as evidence,
				// and only if the command matches the requirement's testPattern
				// (when provided) â€” an unrelated passing test won't satisfy it.
				if (isTest) {
					for (let i = 0; i < this.requiredEvidences.length; i++) {
						const req = this.requiredEvidences[i];
						const reqGen = this.evidenceGeneration[i];
						if (this.evidencedEvidences.has(req.requirement)) continue;
						// Only accept evidence produced after the requirement was registered.
						if (this.generation < reqGen) continue;
						// If a testPattern is specified, the command must match it.
						if (req.testPattern && !new RegExp(req.testPattern, "i").test(command)) continue;
						this.evidencedEvidences.add(req.requirement);
					}
				}
			} else {
				this.successful.delete(key);
				this.failures.set(key, kind);
				if (command.trim() === UNITY_VERIFY_COMMAND && typeof row?.result === "string" && row.result.startsWith("[RimeForge Unity verification FAILED]")) {
					this.unityBlocker = row.result.split("\n")[0]?.slice(0, 500);
				}
			}
		}
	}
	guard(report: string): string | undefined {
		if (!this.dirty) return;
		const missing = [...this.kinds].filter(
			(kind) => ![...this.successful.values()].some((row) => row.kind === kind),
		);
		const observed = [...this.successful.values()].map((row) => row.command);
		const missingTests = [...this.requiredTests].filter(
			(kind) => !this.successful.has(kind + ":test"),
		);
		const failedChecks = [...this.failures.keys()];
		// Evidence gate (P0 fix): requirements that still lack a relevant test.
		const missingEvidence = this.requiredEvidences
			.map((req) => req.requirement)
			.filter((req) => !this.evidencedEvidences.has(req));
		// A generic project can use Go or Unity validation as well; known Go
		// and Unity projects cannot pass from an unrelated language's check.
		if (missing.length === 1 && missing[0] === "general" && observed.length)
			missing.length = 0;
		const normalized = report.replace(/\s+/g, " ");
		if (
			!missing.length &&
			!missingTests.length &&
			!missingEvidence.length &&
			!failedChecks.length &&
			observed.length &&
			observed.every((command) =>
				normalized.includes(command.replace(/\s+/g, " ")),
			)
		)
			return;
		if (this.unityBlocker && /bridge (?:installed but )?did not respond|not found|cannot determine|refusing to overwrite|Unity is in Play Mode|Live Unity compilation timed out/i.test(this.unityBlocker) && missing.includes("unity") && this.denials >= 1) throw new Error("Final verification UNVERIFIED: " + this.unityBlocker + " Work is preserved. Resolve the blocker and continue.");
		if (++this.denials > 4)
			throw new Error(
				"Final verification could not be established after repeated attempts. Work is preserved, but the task is UNVERIFIED. " +
					"Missing checks: " +
					[
						...missing,
						...missingTests.map((kind) => kind + ":test"),
					...missingEvidence.map((req) => "evidence:" + req),
						...failedChecks,
					].join(", ") +
					". Report actual observed checks.",
			);
		return (
			"[SYSTEM] " +
			instruction +
			" Missing verification: " +
			([
				...missing,
				...missingTests.map((kind) => kind + ":test"),
				...missingEvidence.map((req) => "evidence for requirement: " + req),
				...failedChecks,
			].join(", ") || "cite the actual observed command(s)") +
			". Observed successful checks since last edit: " +
			(observed.join("; ") || "(none)") +
			(this.unityBlocker ? ". Actual Unity blocker: " + this.unityBlocker + ". Correct compiler errors before retrying; do not repeat an unchanged environmental blocker" : "") + ". Do not report a successful completion until verified."
		);
	}
}
