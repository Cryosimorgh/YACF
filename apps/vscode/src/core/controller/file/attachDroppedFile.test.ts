// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { DroppedFileRequest } from "@shared/proto/cline/file"
import { attachmentKind, DOCUMENT_EXTENSIONS, IMAGE_EXTENSIONS } from "@shared/attachment-types"
import { URI } from "vscode-uri"
import { attachDroppedFile } from "./attachDroppedFile"

describe("dropped file attachment import", () => {
	let root: string
	const controller = undefined as unknown as Parameters<typeof attachDroppedFile>[0]
	beforeEach(async () => {
		root = await fs.mkdtemp(path.join(os.tmpdir(), "rimeforge-drop-test-"))
		vi.stubEnv("RIMEFORGE_DATA_DIR", root)
	})
	afterEach(async () => {
		vi.unstubAllEnvs()
		await fs.rm(root, { recursive: true, force: true })
	})
	it("shares every supported picker format", () => {
		for (const ext of DOCUMENT_EXTENSIONS) expect(attachmentKind("file." + ext.toUpperCase())).toBe("file")
		for (const ext of IMAGE_EXTENSIONS) expect(attachmentKind("file." + ext.toUpperCase())).toBe("image")
	})
	it("persists exact bytes of dropped documents with collision-safe filenames", async () => {
		const bytes = Buffer.from([0, 1, 2, 255])
		const request = DroppedFileRequest.create({ name: "report.pdf", base64: bytes.toString("base64") })
		const first = await attachDroppedFile(controller, request)
		const second = await attachDroppedFile(controller, request)
		expect(first.error).toBe("")
		expect(second.file).not.toBe(first.file)
		expect(path.basename(first.file)).toBe("report.pdf")
		expect(await fs.readFile(first.file)).toEqual(bytes)
	})
	it("accepts a local file URI and identifies directories separately", async () => {
		const file = path.join(root, "notes.txt")
		await fs.writeFile(file, "hello")
		const result = await attachDroppedFile(controller, DroppedFileRequest.create({ uri: URI.file(file).toString() }))
		expect(result.error).toBe("")
		// vscode-uri normalizes Windows drive letters to lowercase. Compare
		// filesystem identity, not the spelling of the drive prefix.
		expect(path.relative(file, result.file)).toBe("")
		expect(await fs.readFile(result.file, "utf8")).toBe("hello")
		expect((await attachDroppedFile(controller, DroppedFileRequest.create({ uri: URI.file(root).toString() }))).directory).toBe(true)
	})
	it.each(["../evil.pdf", "file.exe", "CON.txt"])("rejects unsafe or unsupported filename %s", async name => {
		const result = await attachDroppedFile(controller, DroppedFileRequest.create({ name, base64: "aGVsbG8=" }))
		expect(result.error).not.toBe("")
		expect(result.file).toBe("")
	})
	it("rejects malformed base64 and remote URIs", async () => {
		expect((await attachDroppedFile(controller, DroppedFileRequest.create({ name: "file.txt", base64: "!!!" }))).error).not.toBe("")
		expect((await attachDroppedFile(controller, DroppedFileRequest.create({ uri: "https://example.com/file.txt" }))).error).not.toBe("")
	})
})
