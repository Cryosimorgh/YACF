// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import type { AgentExtension, AgentHooks } from "@rimeforge/shared";

export function createAgentHooksExtension(
	name: string,
	hooks: AgentHooks | undefined,
): AgentExtension | undefined {
	if (!hooks) {
		return undefined;
	}
	return {
		name,
		manifest: { capabilities: ["hooks"] },
		hooks,
	};
}
