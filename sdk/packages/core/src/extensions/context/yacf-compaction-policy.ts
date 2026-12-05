/** Automatic compaction uses an absolute 90% / 50% budget with hysteresis. */
export const COMPACTION_TRIGGER_RATIO = 0.9;
export const DEFAULT_TARGET_RATIO = 0.5;

export function automaticTarget(maxInputTokens: number, triggerTokens: number): number {
	return Math.max(1, Math.min(Math.floor(maxInputTokens * DEFAULT_TARGET_RATIO), Math.floor(triggerTokens - 1)));
}

/** Suppress repeated attempts against essentially unchanged history. */
export function shouldRetryAutomaticCompaction(
	previousTokens: number | undefined,
	currentTokens: number,
	maxInputTokens: number,
): boolean {
	return previousTokens === undefined ||
		currentTokens >= previousTokens + Math.max(256, maxInputTokens * 0.05);
}

/** Never replace a transcript with an empty, growing, or still oversized result. */
export function usefulAutomaticCompaction(
	before: number, after: number, overhead: number, target: number, count: number,
): boolean {
	return count > 0 && after < before && after + overhead <= target;
}
