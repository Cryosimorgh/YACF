import { GitViewStashRequest, GitViewStashResponse } from "@shared/proto/rimeforge/gitview"
import { HostProvider } from "@/hosts/host-provider"
import { Controller } from ".."

/**
 * Stashes the working-tree changes (used by the standalone Git view's Stash
 * button).
 */
export async function stash(_controller: Controller, request: GitViewStashRequest): Promise<GitViewStashResponse> {
	const resp = await HostProvider.workspace.stashChanges({ message: request.message })
	return GitViewStashResponse.create({
		success: resp.success,
		stashRef: resp.stashRef,
		message: resp.message,
	})
}
