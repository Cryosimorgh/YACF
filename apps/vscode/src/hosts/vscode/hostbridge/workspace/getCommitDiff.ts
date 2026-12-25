import { GetCommitDiffRequest, GetCommitDiffResponse } from "@/shared/proto/index.host"
import { getGitDiff } from "@/utils/git"
import { getCwd } from "@/utils/path"

/**
 * Returns the git diff used to seed commit-message generation: staged changes
 * when present, otherwise the full working-tree diff. The standalone core's
 * commit generator calls this to get the diff it will ask the model to summarize.
 */
export async function getCommitDiff(_request: GetCommitDiffRequest): Promise<GetCommitDiffResponse> {
	const cwd = await getCwd()
	if (!cwd) {
		return GetCommitDiffResponse.create({ diff: "", stagedOnly: false })
	}
	try {
		const staged = await getGitDiff(cwd, true)
		if (staged.trim()) {
			return GetCommitDiffResponse.create({ diff: staged, stagedOnly: true })
		}
		return GetCommitDiffResponse.create({ diff: await getGitDiff(cwd, false), stagedOnly: false })
	} catch {
		return GetCommitDiffResponse.create({ diff: "", stagedOnly: false })
	}
}
