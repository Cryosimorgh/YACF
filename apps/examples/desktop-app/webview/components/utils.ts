// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { formatDisplayUserInput } from "@rimeforge/shared/browser";

export function normalizeTitle(title?: string): string {
	if (!title?.trim()) return "";
	return formatDisplayUserInput(title);
}
