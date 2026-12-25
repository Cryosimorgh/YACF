import { GitViewOpenDiffRequest, GitViewOpenDiffResponse } from "@shared/proto/rimeforge/gitview"
import { HostProvider } from "@/hosts/host-provider"
import { Controller } from ".."

/**
 * Opens a read-only diff of a commit (or the working-tree diff) in the host
 * editor, for a commit-history row's "View changes" action.
 */
export async function openCommitDiff(_controller: Controller, request: GitViewOpenDiffRequest): Promise<GitViewOpenDiffResponse> {
	const resp = await HostProvider.workspace.openCommitDiff({ ref: request.ref })
	return GitViewOpenDiffResponse.create({ success: resp.success })
}
