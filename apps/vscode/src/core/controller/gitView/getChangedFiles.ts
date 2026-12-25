import { GitViewChangedFile, GitViewChangesRequest, GitViewChangesResponse } from "@shared/proto/rimeforge/gitview"
import { HostProvider } from "@/hosts/host-provider"
import { Controller } from ".."

/**
 * Lists changed/staged/untracked files plus branch ahead/behind for the
 * standalone Git view's Source Control panel.
 */
export async function getChangedFiles(_controller: Controller, _request: GitViewChangesRequest): Promise<GitViewChangesResponse> {
	const resp = await HostProvider.workspace.getChangedFiles({})
	return GitViewChangesResponse.create({
		branch: resp.branch,
		ahead: resp.ahead,
		behind: resp.behind,
		files: (resp.files ?? []).map((f) => GitViewChangedFile.create({ path: f.path, status: f.status, isStaged: f.isStaged })),
	})
}
