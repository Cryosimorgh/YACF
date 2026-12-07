// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import type { RuntimeCapabilities } from "./runtime-capabilities";

export function normalizeRuntimeCapabilities(
	...sources: Array<RuntimeCapabilities | undefined>
): RuntimeCapabilities | undefined {
	let toolExecutors: RuntimeCapabilities["toolExecutors"] | undefined;
	let userFileContentLoader: RuntimeCapabilities["userFileContentLoader"];
	let requestToolApproval:
		| RuntimeCapabilities["requestToolApproval"]
		| undefined;

	for (const source of sources) {
		if (!source) continue;
		if (source.userFileContentLoader) userFileContentLoader = source.userFileContentLoader;
		if (source.toolExecutors) {
			toolExecutors = {
				...(toolExecutors ?? {}),
				...source.toolExecutors,
			};
		}
		if (source.requestToolApproval) {
			requestToolApproval = source.requestToolApproval;
		}
	}

	const hasToolExecutors =
		toolExecutors && Object.keys(toolExecutors).length > 0;
	if (!hasToolExecutors && !requestToolApproval && !userFileContentLoader) {
		return undefined;
	}
	return {
		...(hasToolExecutors ? { toolExecutors } : {}),
		...(userFileContentLoader ? { userFileContentLoader } : {}),
		...(requestToolApproval ? { requestToolApproval } : {}),
	};
}
