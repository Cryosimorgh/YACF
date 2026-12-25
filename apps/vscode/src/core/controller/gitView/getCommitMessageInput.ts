import { GitViewMessageInputRequest, GitViewMessageInputResponse } from "@shared/proto/rimeforge/gitview"
import { HostProvider } from "@/hosts/host-provider"
import { Controller } from ".."

/**
 * Prompts the user for the free-form "notes from the developer" input that
 * feeds commit-message generation. Delegates to the host's input box so it
 * works without an in-IDE SCM input box.
 */
export async function getCommitMessageInput(
	_controller: Controller,
	request: GitViewMessageInputRequest,
): Promise<GitViewMessageInputResponse> {
	const resp = await HostProvider.workspace.getCommitMessageInput({ prompt: request.prompt })
	return GitViewMessageInputResponse.create({
		message: resp.message,
		cancelled: resp.cancelled,
	})
}
