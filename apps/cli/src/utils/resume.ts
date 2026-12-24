// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import type { RimeforgeCore } from "@rimeforge/core";
import type { MessageWithMetadata } from "@rimeforge/shared";

export async function loadInteractiveResumeMessages(
	sessionManager: RimeforgeCore,
	resumeSessionId?: string,
): Promise<MessageWithMetadata[] | undefined> {
	const target = resumeSessionId?.trim();
	if (!target) {
		return undefined;
	}
	return await sessionManager.readMessages(target);
}
