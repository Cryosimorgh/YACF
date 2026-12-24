// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { Empty } from "@shared/proto/rimeforge/common"
import { AskResponseRequest } from "@shared/proto/rimeforge/task"
import { Logger } from "@/shared/services/Logger"
import { RimeforgeAskResponse } from "../../../shared/WebviewMessage"
import { Controller } from ".."

/**
 * Handles a response from the webview for a previous ask operation
 *
 * @param controller The controller instance
 * @param request The request containing response type, optional text and optional images
 * @returns Empty response
 */
export async function askResponse(controller: Controller, request: AskResponseRequest): Promise<Empty> {
	try {
		if (!controller.task) {
			Logger.warn("askResponse: No active task to receive response")
			return Empty.create()
		}

		if (request.delivery) {
			if (request.responseType !== "messageResponse") {
				throw new Error("Delivery modes are only available for follow-up messages.")
			}
			if (request.delivery !== "queue" && request.delivery !== "steer" && request.delivery !== "shove") {
				throw new Error("Unknown follow-up delivery mode.")
			}
			await controller.submitYacfFollowup(request.delivery, request.text, request.images, request.files)
			return Empty.create()
		}

		// Map the string responseType to the RimeforgeAskResponse enum
		let responseType: RimeforgeAskResponse
		switch (request.responseType) {
			case "yesButtonClicked":
				responseType = "yesButtonClicked"
				break
			case "noButtonClicked":
				responseType = "noButtonClicked"
				break
			case "messageResponse":
				responseType = "messageResponse"
				break
			default:
				Logger.warn(`askResponse: Unknown response type: ${request.responseType}`)
				return Empty.create()
		}

		// Call the task's handler for webview responses
		await controller.task.handleWebviewAskResponse(responseType, request.text, request.images, request.files)

		return Empty.create()
	} catch (error) {
		Logger.error("Error in askResponse handler:", error)
		throw error
	}
}
