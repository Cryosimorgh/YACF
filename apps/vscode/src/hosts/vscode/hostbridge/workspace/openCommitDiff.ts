import { execFile } from "child_process"
import path from "path"
import { promisify } from "util"
import { OpenCommitDiffRequest, OpenCommitDiffResponse, OpenMultiFileDiffRequest } from "@/shared/proto/index.host"
import { getCwd } from "@/utils/path"
import { openMultiFileDiff } from "../diff/openMultiFileDiff"

const execFileAsync = promisify(execFile)

async function gitShowFile(cwd: string, ref: string, file: string): Promise<string> {
	return execFileAsync("git", ["show", `${ref}:${file}`], { cwd })
		.then((r) => r.stdout)
		.catch(() => "")
}

/**
 * Opens a native diff view of a commit's changes (each changed file shown as a
 * parent-version vs commit-version diff). The standalone git history row uses
 * this to preview a commit; an empty ref falls back to the working-tree diff.
 */
export async function openCommitDiff(request: OpenCommitDiffRequest): Promise<OpenCommitDiffResponse> {
	const cwd = await getCwd()
	const ref = request.ref || "HEAD"
	try {
		const { stdout } = await execFileAsync("git", ["diff-tree", "--no-commit-id", "--name-only", "-r", ref], { cwd })
		const changed = stdout.trim().split("\n").filter(Boolean)
		if (changed.length === 0) {
			return OpenCommitDiffResponse.create({ success: true })
		}

		const diffs = []
		for (const file of changed) {
			const left = await gitShowFile(cwd, `${ref}^`, file)
			const right = await gitShowFile(cwd, ref, file)
			diffs.push({
				filePath: path.join(cwd, file),
				leftContent: left,
				rightContent: right,
			})
		}

		await openMultiFileDiff(OpenMultiFileDiffRequest.create({ title: `${ref} changes`, diffs }))
		return OpenCommitDiffResponse.create({ success: true })
	} catch {
		return OpenCommitDiffResponse.create({ success: false })
	}
}
