// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
/**
 * Repeated tool-call loop detection.
 *
 * @see PLAN.md §3.1 — helpers moved from `packages/agents/src/context/loop-detection.ts`.
 * @see PLAN.md §3.2.3 — public surface of `LoopDetectionTracker`.
 *
 * The pure helpers (`createLoopDetectionState`, `resetLoopDetectionState`,
 * `toolCallSignature`, `checkRepeatedToolCall`) are ported verbatim. The
 * `LoopDetectionTracker` class is a thin wrapper that owns a
 * `LoopDetectionState` and exposes the `inspect()` / `reset()` surface that
 * `SessionRuntime` installs as a `beforeTool` hook per §3.2.3.
 */

import type { LoopDetectionConfig } from "@rimeforge/shared";

// =============================================================================
// Pure helpers (verbatim port)
// =============================================================================

export interface LoopDetectionState {
	lastToolName: string;
	lastToolSignature: string;
	consecutiveIdenticalCount: number;
	// Alternating-pattern detection (P0 fix): a rolling window of recent
	// tool-call signatures so we can spot A→B→A→B→A→B cycles that reset the
	// consecutive-identical counter above and would otherwise loop forever.
	recentSignatures: string[];
	// Progress tracking (P0 enhancement): distinguish productive repetition from stagnation.
	// Tracks observable state changes (file edits, test results, etc.) between repeated calls.
	progressMarkers: ProgressMarker[];
}

export interface ProgressMarker {
	timestamp: number;
	kind: "file_edit" | "test_result" | "command_output" | "state_change";
	hash: string;
}

export function createLoopDetectionState(): LoopDetectionState {
	return {
		lastToolName: "",
		lastToolSignature: "",
		consecutiveIdenticalCount: 0,
		recentSignatures: [],
		progressMarkers: [],
	};
}

export function resetLoopDetectionState(state: LoopDetectionState): void {
	state.lastToolName = "";
	state.lastToolSignature = "";
	state.consecutiveIdenticalCount = 0;
	state.recentSignatures = [];
	state.progressMarkers = [];
}

function sortKeys(value: unknown): unknown {
	if (value == null || typeof value !== "object") return value;
	if (Array.isArray(value)) return value.map(sortKeys);
	const sorted: Record<string, unknown> = {};
	for (const key of Object.keys(value as Record<string, unknown>).sort()) {
		sorted[key] = sortKeys((value as Record<string, unknown>)[key]);
	}
	return sorted;
}

export function toolCallSignature(toolName: string, input: unknown): string {
	const inputSig = serializeInput(input);
	return `${toolName}(${inputSig})`;
}

function serializeInput(input: unknown): string {
	if (input == null) return "null";
	if (typeof input === "string") return input;
	if (typeof input !== "object") return String(input);
	try {
		return JSON.stringify(sortKeys(input));
	} catch {
		return String(input);
	}
}

export interface LoopCheckResult {
	softWarning: boolean;
	hardEscalation: boolean;
	progressDetected: boolean;
}

// Window size for alternating-pattern detection. Must be large enough to
// observe at least ALTERNATION_MIN_REPEATS copies of the longest supported
// cycle. For a 4-call cycle with 3 repetitions we need 12 entries; with a
// buffer for noise we use 16.
const ALTERNATION_WINDOW = 16;
// How many times a repeating short cycle must be observed before we treat it
// as a genuine alternation loop rather than incidental repetition.
const ALTERNATION_MIN_REPEATS = 3;
// Progress marker window: how many recent markers to track.
const PROGRESS_MARKER_WINDOW = 32;
// Minimum distinct progress markers required to consider a loop "productive".
const PROGRESS_THRESHOLD = 2;

/**
 * Detect a repeating short cycle (e.g. A→B→A→B→A→B) in the trailing window.
 *
 * The consecutive-identical counter in {@link checkRepeatedToolCall} resets to 1
 * whenever the tool alternates, so a two-call recovery loop never trips it. This
 * helper looks at the recent signature window and reports the length of the
 * shortest cycle that has repeated at least {@link ALTERNATION_MIN_REPEATS}
 * times, or 0 when no such cycle exists.
 */
export function detectAlternatingCycle(
	recentSignatures: string[],
): { cycleLength: number; repetitions: number } {
	const n = recentSignatures.length;
	if (n < 4) return { cycleLength: 0, repetitions: 0 };
	// Cycle lengths 1..n/2; length 1 is just a repeated identical call (already
	// handled by the consecutive counter), so we focus on lengths >= 2.
	for (let cycle = 2; cycle <= Math.floor(n / 2); cycle++) {
		// Count how many complete copies of the trailing `cycle`-length pattern
		// fit into the window.
		let copies = 1;
		for (let end = n - cycle; end >= cycle; end -= cycle) {
			let matches = true;
			for (let j = 0; j < cycle; j++) {
				if (recentSignatures[end + j] !== recentSignatures[n - cycle + j]) {
					matches = false;
					break;
				}
			}
			if (matches) copies++;
			else break;
		}
		if (copies >= ALTERNATION_MIN_REPEATS) {
			return { cycleLength: cycle, repetitions: copies };
		}
	}
	return { cycleLength: 0, repetitions: 0 };
}

/**
 * Check if recent progress markers indicate productive work vs stagnation.
 * Returns the number of distinct progress markers in the recent window.
 */
export function countDistinctProgressMarkers(state: LoopDetectionState): number {
	const recent = state.progressMarkers.slice(-PROGRESS_MARKER_WINDOW);
	const unique = new Set(recent.map(m => m.hash));
	return unique.size;
}

export function checkRepeatedToolCall(
	state: LoopDetectionState,
	toolName: string,
	signature: string,
	config: LoopDetectionConfig,
): LoopCheckResult {
	const wasIdentical = toolName === state.lastToolName && signature === state.lastToolSignature;
	
	if (wasIdentical) {
		state.consecutiveIdenticalCount++;
	} else {
		state.consecutiveIdenticalCount = 1;
	}
	
	state.lastToolName = toolName;
	state.lastToolSignature = signature;

	// Maintain a bounded rolling window of signatures for alternation detection.
	state.recentSignatures.push(signature);
	if (state.recentSignatures.length > ALTERNATION_WINDOW) {
		state.recentSignatures = state.recentSignatures.slice(-ALTERNATION_WINDOW);
	}

	// Count distinct progress markers to detect productive repetition.
	const distinctProgress = countDistinctProgressMarkers(state);
	const progressDetected = distinctProgress >= PROGRESS_THRESHOLD;

	const alternating = detectAlternatingCycle(state.recentSignatures);
	const alternatingLoop = alternating.cycleLength >= 2;

	// If we're seeing productive progress, soften the loop detection.
	const productiveLoop = progressDetected && (wasIdentical || alternatingLoop);

	return {
		softWarning:
			state.consecutiveIdenticalCount === config.softThreshold ||
			(alternatingLoop && alternating.repetitions === ALTERNATION_MIN_REPEATS && !productiveLoop),
		hardEscalation:
			state.consecutiveIdenticalCount >= config.hardThreshold ||
			(alternatingLoop && alternating.repetitions > ALTERNATION_MIN_REPEATS && !productiveLoop),
		progressDetected,
	};
}

// =============================================================================
// Class wrapper (new — per PLAN.md §3.2.3)
// =============================================================================

/**
 * Verdict returned by {@link LoopDetectionTracker.inspect}.
 *
 * - `"ok"`   — no repeated call detected.
 * - `"soft"` — soft-warning threshold reached; SessionRuntime may surface a
 *              recovery notice but should not block the call.
 * - `"hard"` — hard-escalation threshold reached; SessionRuntime should
 *              stop the run with the provided `message`.
 */
export interface LoopDetectionVerdict {
	kind: "ok" | "soft" | "hard";
	message?: string;
	progressDetected?: boolean;
}

/** Minimal call shape the tracker needs; matches `AgentToolCallPart` subset. */
export interface LoopDetectionCall {
	name: string;
	input: unknown;
}

const DEFAULT_CONFIG: LoopDetectionConfig = {
	softThreshold: 3,
	hardThreshold: 5,
};

/**
 * Per-session repeated-tool-call detector.
 *
 * `SessionRuntime` owns the instance and installs a `beforeTool` hook
 * (see `AgentRuntimeHooks.beforeTool`) that calls `inspect()` to decide
 * whether to return `{ skip, stop, reason }`.
 */
export class LoopDetectionTracker {
	private readonly config: LoopDetectionConfig;
	private readonly state: LoopDetectionState = createLoopDetectionState();

	constructor(config?: Partial<LoopDetectionConfig>) {
		this.config = {
			softThreshold: config?.softThreshold ?? DEFAULT_CONFIG.softThreshold,
			hardThreshold: config?.hardThreshold ?? DEFAULT_CONFIG.hardThreshold,
		};
	}

	/**
	 * Record a progress marker when observable state changes occur (file edits, test results, etc.).
	 * This helps distinguish productive repetition from stagnation.
	 */
	noteProgress(kind: ProgressMarker["kind"], data: unknown): void {
		const hash = this.hashProgressMarker(data);
		this.state.progressMarkers.push({
			timestamp: Date.now(),
			kind,
			hash,
		});
		// Maintain bounded window.
		if (this.state.progressMarkers.length > PROGRESS_MARKER_WINDOW) {
			this.state.progressMarkers = this.state.progressMarkers.slice(-PROGRESS_MARKER_WINDOW);
		}
	}

	private hashProgressMarker(data: unknown): string {
		try {
			const serialized = typeof data === "string" ? data : JSON.stringify(sortKeys(data));
			// Simple hash; we only need equality checks, not cryptographic security.
			let hash = 0;
			for (let i = 0; i < serialized.length; i++) {
				const char = serialized.charCodeAt(i);
				hash = ((hash << 5) - hash) + char;
				hash &= hash; // Convert to 32bit integer
			}
			return hash.toString(36);
		} catch {
			return "error";
		}
	}

	inspect(call: LoopDetectionCall): LoopDetectionVerdict {
		const signature = toolCallSignature(call.name, call.input);
		const result = checkRepeatedToolCall(
			this.state,
			call.name,
			signature,
			this.config,
		);
		const alternating = detectAlternatingCycle(this.state.recentSignatures);
		
		if (result.hardEscalation) {
			return {
				kind: "hard",
				message:
					alternating.cycleLength >= 2
						? `Detected a repeating ${alternating.cycleLength}-call pattern (${alternating.repetitions} times) ending in \`${call.name}\`; stopping to avoid an endless recovery loop.`
						: `Detected ${this.state.consecutiveIdenticalCount} consecutive identical calls to \`${call.name}\`; stopping to avoid a loop.`,
				progressDetected: result.progressDetected,
			};
		}
		if (result.softWarning) {
			return {
				kind: "soft",
				message:
					alternating.cycleLength >= 2
						? `Detected a repeating ${alternating.cycleLength}-call pattern around \`${call.name}\`; try a materially different approach instead of repeating it.`
						: `Detected ${this.state.consecutiveIdenticalCount} consecutive identical calls to \`${call.name}\`; consider trying a different approach.`,
				progressDetected: result.progressDetected,
			};
		}
		return { 
			kind: "ok",
			progressDetected: result.progressDetected,
		};
	}

	reset(): void {
		resetLoopDetectionState(this.state);
	}
}
