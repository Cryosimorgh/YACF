// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { Empty, StringRequest } from "@shared/proto/rimeforge/common"
import * as vscode from "vscode"

const RIMEFORGE_OUTPUT_CHANNEL = vscode.window.createOutputChannel("Rimeforge")

// Appends a log message to all Rimeforge output channels.
export async function debugLog(request: StringRequest): Promise<Empty> {
	RIMEFORGE_OUTPUT_CHANNEL.appendLine(request.value)
	return Empty.create({})
}

// Register the Rimeforge output channel within the VSCode extension context.
export function registerRimeforgeOutputChannel(context: vscode.ExtensionContext): vscode.OutputChannel {
	context.subscriptions.push(RIMEFORGE_OUTPUT_CHANNEL)
	return RIMEFORGE_OUTPUT_CHANNEL
}
