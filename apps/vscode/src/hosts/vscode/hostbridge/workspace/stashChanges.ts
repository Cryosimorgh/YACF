import { execFile } from "child_process"
import { promisify } from "util"
import { StashChangesRequest, StashChangesResponse } from "@/shared/proto/index.host"
import { getCwd } from "@/utils/path"

const execFileAsync = promisify(execFile)

/**
 * Runs `git stash push -m <message>` in the workspace repo. The standalone
 * source-control view calls this to stash working-tree changes.
 */
export async function stashChanges(request: StashChangesRequest): Promise<StashChangesResponse> {
	const cwd = await getCwd()
	try {
		const { stdout } = await execFileAsync("git", ["stash", "push", "-m", request.message || "RimeForge stash"], {
			cwd,
		})
		const stashRef = /stash@\{\d+\}/.exec(stdout)?.[0] ?? ""
		return StashChangesResponse.create({ success: true, stashRef: stashRef, message: stdout.trim() })
	} catch (error) {
		return StashChangesResponse.create({ success: false, stashRef: "", message: String(error?.message ?? error) })
	}
}
