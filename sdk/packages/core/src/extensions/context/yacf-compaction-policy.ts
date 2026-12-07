// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
/** Automatic compaction normally uses a 90% trigger and 50% target. */
export const COMPACTION_TRIGGER_RATIO = 0.9;
export const DEFAULT_TARGET_RATIO = 0.5;

export function automaticTarget(maxInputTokens: number, triggerTokens: number): number {
	return Math.max(
		1,
		Math.min(Math.floor(maxInputTokens * DEFAULT_TARGET_RATIO), Math.floor(triggerTokens - 1)),
	);
}

/** Reserve configured generation tokens even when the catalog claims the full window as input. */
export function reserveOutput(
	inputLimit: number,
	contextWindow: number | undefined,
	outputTokens: number | undefined,
): number {
	if (typeof contextWindow !== "number" || !Number.isFinite(contextWindow) || contextWindow <= 0 ||
		typeof outputTokens !== "number" || !Number.isFinite(outputTokens) || outputTokens <= 0) {
		return inputLimit;
	}
	return Math.max(0, Math.min(inputLimit, Math.floor(contextWindow - outputTokens)));
}

/** Calibrate against the estimate of the request that actually produced the usage report. */
export function estimatePreflightBudget(
	inputLimit: number,
	currentEstimate: number,
	previousEstimate: number | undefined,
	previousActual: number,
	maxFactor = 4,
): { budget: number; factor: number } {
	const reference = previousEstimate && previousEstimate > 0 ? previousEstimate : currentEstimate;
	const factor = previousActual > 0 && reference > 0
		? Math.min(maxFactor, Math.max(1, previousActual / reference))
		: 1;
	return { budget: inputLimit / factor, factor };
}

/** A large new prompt may make the preferred target impossible, even after history is removed. */
export function targetIncludingNewInput(
	budget: number,
	trigger: number,
	protectedTokens: number,
): number {
	const preferred = automaticTarget(budget, trigger);
	const margin = Math.min(Math.floor(budget * 0.05), 4096);
	return Math.min(Math.floor(budget), Math.max(preferred, Math.ceil(protectedTokens + margin)));
}

export function shouldRetryAutomaticCompaction(
	previousTokens: number | undefined,
	currentTokens: number,
	maxInputTokens: number,
	hardOverflow = false,
): boolean {
	return hardOverflow || previousTokens === undefined ||
		currentTokens >= previousTokens + Math.max(256, maxInputTokens * 0.05);
}

export function usefulAutomaticCompaction(
	before: number,
	after: number,
	overhead: number,
	target: number,
	count: number,
): boolean {
	return count > 0 && after < before && after + overhead <= target;
}
