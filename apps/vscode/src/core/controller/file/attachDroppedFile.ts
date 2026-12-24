// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import fs from "node:fs/promises"
import path from "node:path"
import { attachmentKind, MAX_ATTACHMENT_BYTES } from "@shared/attachment-types"
import { DroppedFileRequest, DroppedFileResponse } from "@shared/proto/rimeforge/file"
import { resolveDataDirFromEnv } from "@shared/storage/storage-context"
import { URI } from "vscode-uri"
import { prepareAttachment } from "@/integrations/misc/process-files"
import type { Controller } from ".."

export async function attachDroppedFile(_controller: Controller, request: DroppedFileRequest): Promise<DroppedFileResponse> {
	let stagingDir: string | undefined
	let retain = false
	try {
		let target: string
		if (request.uri) {
			const uri = URI.parse(request.uri, true)
			if (uri.scheme !== "file" && uri.scheme !== "vscode-file") throw new Error("Only local files can be attached.")
			target = uri.fsPath
			if (!path.isAbsolute(target)) throw new Error("Invalid local file path.")
			if ((await fs.stat(target)).isDirectory()) return DroppedFileResponse.create({ directory: true })
		} else {
			const name = request.name
			if (
				!name ||
				name.length > 240 ||
				/[\\/:*?"<>|\x00-\x1f]/.test(name) ||
				/[. ]$/.test(name) ||
				/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(name) ||
				!attachmentKind(name)
			) {
				throw new Error("Unsupported attachment or invalid filename.")
			}
			if (
				request.base64.length > Math.ceil(MAX_ATTACHMENT_BYTES / 3) * 4 ||
				!/^[A-Za-z0-9+/]*={0,2}$/.test(request.base64)
			) {
				throw new Error("Attachment is invalid or exceeds 20 MB.")
			}
			const bytes = Buffer.from(request.base64, "base64")
			if (bytes.length > MAX_ATTACHMENT_BYTES || bytes.toString("base64") !== request.base64)
				throw new Error("Invalid or oversized attachment.")
			const root = path.join(resolveDataDirFromEnv(), "attachments")
			await fs.mkdir(root, { recursive: true, mode: 0o700 })
			stagingDir = await fs.mkdtemp(path.join(root, "drop-"))
			target = path.join(stagingDir, name)
			await fs.writeFile(target, bytes, { flag: "wx", mode: 0o600 })
		}
		const item = await prepareAttachment(target)
		retain = item.type === "file"
		return DroppedFileResponse.create(item.type === "image" ? { image: item.data } : { file: item.data })
	} catch (error) {
		return DroppedFileResponse.create({ error: error instanceof Error ? error.message : "Could not attach dropped file." })
	} finally {
		if (stagingDir && !retain) await fs.rm(stagingDir, { recursive: true, force: true }).catch(() => undefined)
	}
}
