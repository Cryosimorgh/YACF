// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
// Shared picker and drag/drop policy. Keep supported formats in one place.
export const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "webp"] as const
export const DOCUMENT_EXTENSIONS = ["xml", "json", "txt", "log", "md", "docx", "ipynb", "pdf", "xlsx", "csv"] as const
export const MAX_ATTACHMENT_BYTES = 20 * 1000 * 1024
export function attachmentKind(name: string): "image" | "file" | undefined {
	const ext = name.split(".").pop()?.toLowerCase()
	if (!name.includes(".") || !ext) return undefined
	if ((IMAGE_EXTENSIONS as readonly string[]).includes(ext)) return "image"
	if ((DOCUMENT_EXTENSIONS as readonly string[]).includes(ext)) return "file"
	return undefined
}
