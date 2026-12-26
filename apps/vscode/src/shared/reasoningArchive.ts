// Versioned, backwards-compatible UI-only reasoning storage. Never use this
// representation as model context (provider reasoning is retained separately).
export const REASONING_ARCHIVE_PREFIX = "rimeforge:reasoning-gzip:v1:"
export const REASONING_PAGE_SIZE = 16_384

export interface ReasoningArchive {
	pages: string[]
	/** The message text contains an additional, not-yet-sealed page. */
	tail: boolean
}

export function isReasoningArchive(value: string | undefined): boolean {
	return value?.startsWith(REASONING_ARCHIVE_PREFIX) === true
}

export function parseReasoningArchive(value: string | undefined): ReasoningArchive | undefined {
	if (!value || !isReasoningArchive(value)) return undefined
	try {
		const result = JSON.parse(value.slice(REASONING_ARCHIVE_PREFIX.length)) as ReasoningArchive
		if (Array.isArray(result.pages) && result.pages.every((page) => typeof page === "string") && typeof result.tail === "boolean") {
			return result
		}
	} catch {
		// A damaged archive must not prevent the conversation from opening.
	}
	return undefined
}
