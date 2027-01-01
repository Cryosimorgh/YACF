// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import fs from "node:fs/promises"
import sizeOf from "image-size"
import path from "node:path"
import { HostProvider } from "@/hosts/host-provider"
import { ShowMessageType, ShowOpenDialogueFilterOption } from "@/shared/proto/host/window"
import { Logger } from "@/shared/services/Logger"
import { attachmentKind, DOCUMENT_EXTENSIONS, IMAGE_EXTENSIONS, MAX_ATTACHMENT_BYTES } from "@shared/attachment-types"

export async function prepareAttachment(filePath: string): Promise<{ type: "image" | "file"; data: string }> {
	const name = path.basename(filePath)
	const type = attachmentKind(name)
	if (!type) throw new Error("Unsupported file type: " + name)
	const stats = await fs.stat(filePath)
	if (!stats.isFile()) throw new Error("Not a file: " + name)
	if (stats.size > MAX_ATTACHMENT_BYTES) throw new Error("File exceeds 20 MB: " + name)
	if (type === "file") return { type, data: filePath }
	const buffer = await fs.readFile(filePath)
	if (buffer.length > MAX_ATTACHMENT_BYTES) throw new Error("File exceeds 20 MB: " + name)
	const dimensions = sizeOf(new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength))
	if (!dimensions.width || !dimensions.height || dimensions.width > 7500 || dimensions.height > 7500) {
		throw new Error("Image dimensions exceed 7500px or are invalid: " + name)
	}
	const ext = path.extname(name).toLowerCase()
	const mime = ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : "image/" + ext.slice(1)
	if (dimensions.type !== (mime === "image/jpeg" ? "jpg" : mime.slice(6))) {
		throw new Error("Image contents do not match the file extension: " + name)
	}
	return { type, data: "data:" + mime + ";base64," + buffer.toString("base64") }
}

export async function selectFiles(imagesAllowed: boolean): Promise<{ images: string[]; files: string[] }> {
	const response = await HostProvider.window.showOpenDialogue({
		canSelectMany: true,
		openLabel: "Select",
		filters: { files: imagesAllowed ? [...IMAGE_EXTENSIONS, ...DOCUMENT_EXTENSIONS] : [...DOCUMENT_EXTENSIONS] } as ShowOpenDialogueFilterOption,
	})
	const images: string[] = []
	const files: string[] = []
	for (const filePath of response.paths ?? []) {
		try {
			if (!imagesAllowed && attachmentKind(filePath) === "image") continue
			const attachment = await prepareAttachment(filePath)
			;(attachment.type === "image" ? images : files).push(attachment.data)
		} catch (error) {
			Logger.warn("Attachment rejected: " + String(error))
			void HostProvider.window.showMessage({ type: ShowMessageType.ERROR, message: error instanceof Error ? error.message : "Could not attach file." })
		}
	}
	return { images, files }
}
