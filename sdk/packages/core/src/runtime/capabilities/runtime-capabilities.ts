// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import type { ToolApprovalRequest, ToolApprovalResult } from "@rimeforge/shared";
import type { ToolExecutors } from "../../extensions/tools";

export interface RuntimeCapabilities {
	/** Local host document extraction for explicitly attached files. */
	userFileContentLoader?: (path: string) => Promise<string>;
	toolExecutors?: Partial<ToolExecutors>;
	requestToolApproval?: (
		request: ToolApprovalRequest,
	) => Promise<ToolApprovalResult> | ToolApprovalResult;
}
