import { execFile } from "child_process"
import { promisify } from "util"
import { CommitHistoryEntry, GetCommitHistoryRequest, GetCommitHistoryResponse } from "@/shared/proto/index.host"
import { getCwd } from "@/utils/path"

const execFileAsync = promisify(execFile)

/**
 * Lists recent commits on the requested branch (default HEAD), parsed from
 * `git log`. The standalone git history view calls this to render the commit
 * list (with color-coded subjects in the webview).
 */
export async function getCommitHistory(request: GetCommitHistoryRequest): Promise<GetCommitHistoryResponse> {
	const cwd = await getCwd()
	const limit = request.limit && request.limit > 0 ? request.limit : 100
	const ref = request.branch || "HEAD"

	let branch = ref
	try {
		branch = (await execFileAsync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd })).stdout.trim()
	} catch {
		// Not a repo / no branch — keep the requested ref as the label.
	}

	try {
		const { stdout } = await execFileAsync(
			"git",
			["log", "-n", String(limit), "--format=%H%n%h%n%s%n%an%n%ad", "--date=short", ref],
			{ cwd },
		)
		const lines = stdout.trim() ? stdout.trim().split("\n") : []
		const entries: CommitHistoryEntry[] = []
		for (let i = 0; i + 4 < lines.length; i += 5) {
			entries.push({
				hash: lines[i],
				shortHash: lines[i + 1],
				subject: lines[i + 2],
				author: lines[i + 3],
				date: lines[i + 4],
			})
		}
		return GetCommitHistoryResponse.create({ branch, isRepo: true, entries })
	} catch {
		return GetCommitHistoryResponse.create({ branch, isRepo: false, entries: [] })
	}
}
