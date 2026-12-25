import { execFile } from "child_process"
import { promisify } from "util"
import { ChangedFile, GetChangedFilesRequest, GetChangedFilesResponse } from "@/shared/proto/index.host"
import { getCwd } from "@/utils/path"

const execFileAsync = promisify(execFile)

/**
 * Reports the current branch, ahead/behind counts, and the working-tree changed
 * files (porcelain). The standalone git source-control view calls this to render
 * the changed-files list with per-file staged/unstaged state.
 */
export async function getChangedFiles(_request: GetChangedFilesRequest): Promise<GetChangedFilesResponse> {
	const cwd = await getCwd()

	let branch = ""
	try {
		branch = (await execFileAsync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd })).stdout.trim()
	} catch {
		// Not a repo — branch stays empty.
	}

	let ahead = 0
	let behind = 0
	try {
		const { stdout } = await execFileAsync("git", ["rev-list", "--left-right", "--count", "HEAD...@{u}"], { cwd })
		;[ahead, behind] = stdout
			.trim()
			.split(/\s+/)
			.map((n) => Number(n) || 0)
	} catch {
		// No upstream tracking branch — counts stay zero.
	}

	try {
		const { stdout } = await execFileAsync("git", ["status", "--porcelain"], { cwd })
		const files: ChangedFile[] = []
		for (const line of stdout.split("\n")) {
			if (line.length < 3) {
				continue
			}
			const x = line.charAt(0)
			const y = line.charAt(1)
			let p = line.slice(3)
			// Renames use "orig -> new"; use the new path.
			if (p.includes(" -> ")) {
				p = p.split(" -> ").pop() as string
			}
			const untracked = x === "?" || y === "?"
			files.push({
				path: p,
				status: untracked ? "untracked" : [x, y].filter((c) => c !== " ").join(""),
				isStaged: x !== " ",
			})
		}
		return GetChangedFilesResponse.create({ branch, ahead, behind, files })
	} catch {
		return GetChangedFilesResponse.create({ branch, ahead, behind, files: [] })
	}
}
