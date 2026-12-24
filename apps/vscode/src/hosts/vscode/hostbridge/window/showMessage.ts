// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { window } from "vscode"
import { SelectedResponse, ShowMessageRequest, ShowMessageType } from "@/shared/proto/index.host"

const DEFAULT_OPTIONS = { modal: false, items: [] } as const

export async function showMessage(request: ShowMessageRequest): Promise<SelectedResponse> {
	const { type, options } = request
	// Normalize only product-name text; preserve external provider names,
	// file paths, command identifiers and compatibility IDs.
	const brand = (text: string) =>
		text.replace(/\bRimeforge\b/g, "RimeForge").replace(/(?<![\w./@-])Rimeforge(?![\w./-]|Pass\b|Bot\b)/g, "RimeForge")
	const message = brand(request.message)
	const { modal, detail, items } = { ...DEFAULT_OPTIONS, ...options }
	const option = { modal, detail }

	let selectedOption: string | undefined

	switch (type) {
		case ShowMessageType.ERROR:
			selectedOption = await window.showErrorMessage(message, option, ...items)
			break
		case ShowMessageType.WARNING:
			selectedOption = await window.showWarningMessage(message, option, ...items)
			break
		default:
			selectedOption = await window.showInformationMessage(message, option, ...items)
			break
	}

	return SelectedResponse.create({ selectedOption })
}
