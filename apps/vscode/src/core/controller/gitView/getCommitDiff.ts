import { GitViewDiffRequest, GitViewDiffResponse } from "@shared/proto/rimeforge/gitview"
import { HostProvider } from "@/hosts/host-provider"
import { Controller } from ".."

/**
 * Returns the git diff used to seed commit-message generation (staged changes
 * when present, otherwise the full working-tree diff).
 */
export async function getCommitDiff(_controller: Controller, _request: GitViewDiffRequest): Promise<GitViewDiffResponse> {
	const resp = await HostProvider.workspace.getCommitDiff({})
	return GitViewDiffResponse.create({
		diff: resp.diff,
		stagedOnly: resp.stagedOnly,
	})
}
