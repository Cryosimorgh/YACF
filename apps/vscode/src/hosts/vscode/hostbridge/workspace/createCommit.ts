import { execFile } from "child_process"
import { promisify } from "util"
import { CreateCommitRequest, CreateCommitResponse } from "@/shared/proto/index.host"
import { getCwd } from "@/utils/path"

const execFileAsync = promisify(execFile)

/**
 * Runs `git commit -m <message>` (optionally `--all`) in the workspace repo.
 * The standalone source-control view calls this to create a commit after the
 * user enters a message.
 */
export async function createCommit(request: CreateCommitRequest): Promise<CreateCommitResponse> {
	const cwd = await getCwd()
	const args = ["commit", "-m", request.message]
	if (request.all) {
		args.push("--all")
	}
	try {
		const { stdout } = await execFileAsync("git", args, { cwd })
		const hash = /commit ([a-f0-9]+)/.exec(stdout)?.[1] ?? ""
		return CreateCommitResponse.create({ success: true, message: stdout.trim(), commitHash: hash })
	} catch (error) {
		return CreateCommitResponse.create({ success: false, message: String(error?.message ?? error), commitHash: "" })
	}
}
