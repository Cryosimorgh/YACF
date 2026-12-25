import { GitViewCommitRequest, GitViewCommitResponse } from "@shared/proto/rimeforge/gitview"
import { HostProvider } from "@/hosts/host-provider"
import { Controller } from ".."

/**
 * Creates a commit with the given message (used by the standalone Git view's
 * Commit button after a message is generated or typed).
 */
export async function commit(_controller: Controller, request: GitViewCommitRequest): Promise<GitViewCommitResponse> {
	const resp = await HostProvider.workspace.createCommit({ message: request.message, all: request.all })
	return GitViewCommitResponse.create({
		success: resp.success,
		message: resp.message,
		commitHash: resp.commitHash,
	})
}
