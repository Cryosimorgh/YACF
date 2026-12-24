// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { deflateRawSync, gzipSync } from "node:zlib"
import { attachmentKind, DOCUMENT_EXTENSIONS, IMAGE_EXTENSIONS } from "@shared/attachment-types"
import { DroppedFileRequest } from "@shared/proto/rimeforge/file"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { URI } from "vscode-uri"
import { archiveAttachmentPreview } from "@/integrations/misc/archive-attachment"
import { extractTextFromFile } from "@/integrations/misc/extract-text"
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
		expect(
			(await attachDroppedFile(controller, DroppedFileRequest.create({ uri: URI.file(root).toString() }))).directory,
		).toBe(true)
	})
	it.each(["../evil.pdf", "file.exe", "CON.txt"])("rejects unsafe or unsupported filename %s", async (name) => {
		const result = await attachDroppedFile(controller, DroppedFileRequest.create({ name, base64: "aGVsbG8=" }))
		expect(result.error).not.toBe("")
		expect(result.file).toBe("")
	})
	it.each([
		"logs.jsonl",
		"data.ndjson",
		"main.py",
		"script.ps1",
		"run.sh",
		"code.ts",
		"main.cs",
		"main.rs",
		"main.go",
		"Dockerfile",
		"Makefile",
		"project.R",
		"archive.rar",
		"archive.7z",
		"archive.tar.xz",
	])("attaches %s without altering its bytes", async (name) => {
		const bytes = Buffer.from("test data\n")
		const result = await attachDroppedFile(controller, DroppedFileRequest.create({ name, base64: bytes.toString("base64") }))
		expect(result.error).toBe("")
		expect(await fs.readFile(result.file)).toEqual(bytes)
	})
	it("passes JSONL and scripts through the normal text loader", async () => {
		const jsonl = path.join(root, "events.jsonl")
		const script = path.join(root, "script.py")
		await fs.writeFile(jsonl, '{"event":"start"}\n{"event":"stop"}\n')
		await fs.writeFile(script, 'print("read, never execute")\n')
		expect(await extractTextFromFile(jsonl)).toContain('{"event":"stop"}')
		expect(await extractTextFromFile(script)).toContain('print("read, never execute")')
	})
	it("decodes gzipped JSONL without modifying the original archive", async () => {
		const file = path.join(root, "events.jsonl.gz")
		const bytes = gzipSync(Buffer.from('{"event":"hello"}\n'))
		await fs.writeFile(file, bytes)
		expect(await extractTextFromFile(file)).toContain('{"event":"hello"}')
		expect(await fs.readFile(file)).toEqual(bytes)
		expect(await fs.readdir(root)).toEqual(["events.jsonl.gz"])
	})
	it("reads a deflated ZIP member and omits traversal names", async () => {
		const file = path.join(root, "source.zip")
		// Build a minimal two-entry ZIP fixture without external binaries.
		const entries = [
			["main.py", "print(42)"],
			["../escape.py", "do not include"],
		]
		const locals: Buffer[] = [],
			central: Buffer[] = []
		let offset = 0
		for (const [name, text] of entries) {
			const filename = Buffer.from(name),
				raw = Buffer.from(text),
				packed = deflateRawSync(raw)
			const local = Buffer.alloc(30),
				directory = Buffer.alloc(46)
			local.writeUInt32LE(0x04034b50)
			local.writeUInt16LE(20, 4)
			local.writeUInt16LE(8, 8)
			local.writeUInt32LE(packed.length, 18)
			local.writeUInt32LE(raw.length, 22)
			local.writeUInt16LE(filename.length, 26)
			directory.writeUInt32LE(0x02014b50)
			directory.writeUInt16LE(20, 6)
			directory.writeUInt16LE(8, 10)
			directory.writeUInt32LE(packed.length, 20)
			directory.writeUInt32LE(raw.length, 24)
			directory.writeUInt16LE(filename.length, 28)
			directory.writeUInt32LE(offset, 42)
			locals.push(local, filename, packed)
			central.push(directory, filename)
			offset += local.length + filename.length + packed.length
		}
		const dir = Buffer.concat(central),
			end = Buffer.alloc(22)
		end.writeUInt32LE(0x06054b50)
		end.writeUInt16LE(entries.length, 8)
		end.writeUInt16LE(entries.length, 10)
		end.writeUInt32LE(dir.length, 12)
		end.writeUInt32LE(offset, 16)
		await fs.writeFile(file, Buffer.concat([...locals, dir, end]))
		const preview = await archiveAttachmentPreview(file)
		expect(preview).toContain("main.py")
		expect(preview).toContain("print(42)")
		expect(preview).not.toContain("../escape.py")
		expect(preview).not.toContain("do not include")
		expect(await fs.readdir(root)).toEqual(["source.zip"])
	})

	it("rejects malformed base64 and remote URIs", async () => {
		expect(
			(await attachDroppedFile(controller, DroppedFileRequest.create({ name: "file.txt", base64: "!!!" }))).error,
		).not.toBe("")
		expect(
			(await attachDroppedFile(controller, DroppedFileRequest.create({ uri: "https://example.com/file.txt" }))).error,
		).not.toBe("")
	})
})
