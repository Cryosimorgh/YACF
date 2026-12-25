import { GitViewCommit, GitViewHistoryRequest, GitViewHistoryResponse } from "@shared/proto/rimeforge/gitview"
import { HostProvider } from "@/hosts/host-provider"
import { Controller } from ".."

/**
 * Lists recent commits for the standalone Git view's history panel. Delegates to
 * the host bridge's `getCommitHistory` (VS Code serves it via its Git tooling;
 * a native host serves it via its VCS API).
 */
export async function getHistory(_controller: Controller, request: GitViewHistoryRequest): Promise<GitViewHistoryResponse> {
	const resp = await HostProvider.workspace.getCommitHistory({ branch: "", limit: request.limit || 25 })
	return GitViewHistoryResponse.create({
		branch: resp.branch,
		isRepo: resp.isRepo,
		entries: (resp.entries ?? []).map((e) =>
			GitViewCommit.create({
				hash: e.hash,
				shortHash: e.shortHash,
				subject: e.subject,
				author: e.author,
				date: e.date,
			}),
		),
	})
}
