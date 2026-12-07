// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { formatSessionPluginIssue } from "@rimeforge/core";
import type { SessionPluginIssue } from "@rimeforge/shared";

/**
 * One warning line per plugin the session asked for but could not load.
 * Plugins the user turned off (settings or session policy) are not warnings.
 */
export function formatPluginIssueWarnings(
	issues: ReadonlyArray<SessionPluginIssue> | undefined,
): string[] {
	return (issues ?? [])
		.filter((issue) => issue.state === "failed")
		.map(formatSessionPluginIssue);
}
