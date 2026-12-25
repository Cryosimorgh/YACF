import * as vscode from "vscode"
import { GetCommitMessageInputRequest, GetCommitMessageInputResponse } from "@/shared/proto/index.host"

/**
 * Prompts the host user for the commit message / "notes from the developer"
 * input that feeds commit-message generation. The standalone core's commit
 * generator calls this over the host bridge (it has no in-IDE SCM input box),
 * so on VS Code this opens a native input box.
 */
export async function getCommitMessageInput(request: GetCommitMessageInputRequest): Promise<GetCommitMessageInputResponse> {
	const value = await vscode.window.showInputBox({
		title: "Commit Message",
		prompt: request.prompt || "Commit message",
		ignoreFocusOut: true,
	})
	return GetCommitMessageInputResponse.create({
		message: value ?? "",
		cancelled: value === undefined,
	})
}
