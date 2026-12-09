// Read-only archive previews. Never unpack into the workspace or execute members.
import { spawn } from "node:child_process"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { gunzipSync, brotliDecompressSync, inflateRawSync } from "node:zlib"
import { isBinaryFile } from "isbinaryfile"
import { attachmentKind, isArchiveAttachment, MAX_ATTACHMENT_BYTES } from "@shared/attachment-types"

const MAX_OUTPUT = 360 * 1024
const MAX_MEMBER = 128 * 1024
const MAX_ENTRIES = 500
const MAX_READ = 40
const MAX_EXPANDED = 8 * 1024 * 1024
const MAX_LIST_BYTES = 256 * 1024
const TIME_LIMIT = 15000

type Member = { name: string; read?: () => Promise<Buffer>; singleStream?: boolean }
function safeName(name: string): boolean {
	return !!name && name.length <= 1024 && !/[\x00-\x1f\x7f\\*?\[\]]/.test(name) &&
		!/^[\/@-]/.test(name) && !/^[a-z]:/i.test(name) && !name.split("/").includes("..")
}
function textMember(name: string): boolean {
	return safeName(name) && !name.endsWith("/") && attachmentKind(name) === "file" &&
		!isArchiveAttachment(name) && !/\.(pdf|xlsx|docx|ipynb)$/i.test(name)
}
function range(buffer: Buffer, start: number, length: number): Buffer {
	if (!Number.isSafeInteger(start) || !Number.isSafeInteger(length) || start < 0 || length < 0 || start + length > buffer.length) {
		throw new Error("Invalid archive bounds")
	}
	return buffer.subarray(start, start + length)
}

// Ordinary ZIP/ZIPX central-directory entries. ZIP64, encryption and uncommon
// compression methods fall back to the installed libarchive/7-Zip reader.
function zipMembers(bytes: Buffer): Member[] {
	let end = -1
	for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
		if (bytes.readUInt32LE(i) === 0x06054b50 && i + 22 + bytes.readUInt16LE(i + 20) === bytes.length) { end = i; break }
	}
	if (end < 0) throw new Error("Invalid ZIP directory")
	const count = bytes.readUInt16LE(end + 10)
	if (bytes.readUInt16LE(end + 4) || bytes.readUInt16LE(end + 6) || count === 65535) throw new Error("Multi-volume or ZIP64 archive")
	let pos = bytes.readUInt32LE(end + 16)
	const directoryEnd = pos + bytes.readUInt32LE(end + 12)
	if (directoryEnd > end) throw new Error("Invalid ZIP directory bounds")
	const out: Member[] = []
	for (let i = 0; i < Math.min(count, MAX_ENTRIES); i++) {
		const header = range(bytes, pos, 46)
		if (header.readUInt32LE(0) !== 0x02014b50) throw new Error("Invalid ZIP member")
		const flags = header.readUInt16LE(8), method = header.readUInt16LE(10)
		const compressed = header.readUInt32LE(20), expanded = header.readUInt32LE(24)
		const nameLength = header.readUInt16LE(28), extraLength = header.readUInt16LE(30), commentLength = header.readUInt16LE(32)
		const name = range(bytes, pos + 46, nameLength).toString("utf8")
		const offset = header.readUInt32LE(42)
		const unixMode = header.readUInt32LE(38) >>> 16
		pos += 46 + nameLength + extraLength + commentLength
		if (pos > directoryEnd) throw new Error("Invalid ZIP directory size")
		if (!safeName(name)) continue
		const regular = (unixMode & 0xf000) === 0 || (unixMode & 0xf000) === 0x8000
		const member: Member = { name }
		if (regular && !(flags & 1) && expanded <= MAX_MEMBER && (method === 0 || method === 8)) {
			member.read = async () => {
				const local = range(bytes, offset, 30)
				if (local.readUInt32LE(0) !== 0x04034b50 || local.readUInt16LE(8) !== method || (local.readUInt16LE(6) & 1)) throw new Error("Invalid ZIP local header")
				const data = range(bytes, offset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28), compressed)
				const output = method === 0 ? data : inflateRawSync(data, { maxOutputLength: MAX_MEMBER })
				if (output.length !== expanded || output.length > MAX_MEMBER) throw new Error("ZIP member size mismatch")
				return output
			}
		}
		out.push(member)
	}
	return out
}
function tarMembers(bytes: Buffer): Member[] {
	const out: Member[] = []
	let offset = 0
	for (let i = 0; i < MAX_ENTRIES && offset + 512 <= bytes.length; i++) {
		const header = bytes.subarray(offset, offset + 512)
		if (header.every(byte => byte === 0)) break
		const raw = (start: number, length: number) => header.subarray(start, start + length).toString("utf8").split("\0")[0] ?? ""
		const checksumText = raw(148, 8).trim()
		const checksum = header.reduce((sum, byte, index) => sum + (index >= 148 && index < 156 ? 32 : byte), 0)
		if (!/^[0-7]+$/.test(checksumText) || Number.parseInt(checksumText, 8) !== checksum) throw new Error("Invalid TAR header checksum")
		const sizeText = raw(124, 12).trim()
		if (!/^[0-7]+$/.test(sizeText)) throw new Error("Unsupported TAR member size")
		const size = Number.parseInt(sizeText, 8)
		const prefix = raw(345, 155)
		const name = (prefix ? prefix + "/" : "") + raw(0, 100)
		const type = raw(156, 1)
		const start = offset + 512
		const data = range(bytes, start, size)
		offset = start + Math.ceil(size / 512) * 512
		if (type === "x" || type === "g" || type === "L" || type === "K") throw new Error("Extended TAR headers require libarchive")
		if (!safeName(name)) continue
		out.push({ name, read: (!type || type === "0") && size <= MAX_MEMBER ? async () => data : undefined })
	}
	if (!out.length && bytes.length > 1024 && !bytes.subarray(0, 512).every(byte => byte === 0)) throw new Error("Invalid TAR archive")
	return out
}
function run(tool: string, args: string[], limit: number, deadline: number): Promise<Buffer> {
	return new Promise((resolve, reject) => {
		const remaining = deadline - Date.now()
		if (remaining <= 0) { reject(new Error("Archive preview time limit reached")); return }
		const child = spawn(tool, args, { cwd: os.tmpdir(), windowsHide: true, stdio: ["ignore", "pipe", "ignore"], shell: false })
		const chunks: Buffer[] = []
		let total = 0, finished = false
		const done = (error?: Error) => {
			if (finished) return
			finished = true
			clearTimeout(timer)
			if (error) { child.kill(); reject(error) } else resolve(Buffer.concat(chunks, total))
		}
		const timer = setTimeout(() => done(new Error("Archive reader timed out")), Math.min(remaining, 5000))
		child.stdout.on("data", (chunk: Buffer) => {
			total += chunk.length
			if (total > limit) done(new Error("Archive output exceeded safety limit"))
			else if (!finished) chunks.push(chunk)
		})
		child.on("error", done)
		child.on("close", code => done(code === 0 ? undefined : new Error("Archive reader failed")))
	})
}
async function compressedStream(file: string, deadline: number): Promise<Member[] | undefined> {
	const match = /\.(bz2|bzip2|xz|zst|zstd|lz|lzma|lz4|z)$/i.exec(file)
	if (!match) return undefined
	const inner = path.basename(file).slice(0, -match[0].length)
	if (/\.tar$/i.test(inner)) return undefined
	const ext = match[1].toLowerCase()
	const tool = ext === "bz2" || ext === "bzip2" ? "bzip2" : ext === "zst" || ext === "zstd" ? "zstd" : ext === "lz" ? "lzip" : ext === "z" ? "gzip" : ext
	try {
		const data = await run(tool, ["-dc", "--", file], MAX_EXPANDED, deadline)
		return [{ name: inner, singleStream: true, read: async () => data.subarray(0, MAX_MEMBER) }]
	} catch { return undefined }
}
async function externalMembers(file: string, deadline: number): Promise<Member[]> {
	const stream = await compressedStream(file, deadline)
	if (stream) return stream
	const tools = process.platform === "win32"
		? [path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe"), path.join(process.env.ProgramFiles || "C:\\Program Files", "7-Zip", "7z.exe"), "7z.exe", "7zz.exe"]
		: ["bsdtar", "tar", "7zz", "7z", "unzip"]
	for (const tool of tools) {
		if (Date.now() >= deadline) break
		try {
			const isSeven = /(?:^|[\\/])7z(?:z)?(?:\.exe)?$/i.test(tool)
			const isUnzip = tool === "unzip"
			const data = await run(tool, isSeven ? ["l", "-slt", "-sccUTF-8", "--", file] : isUnzip ? ["-Z1", file] : ["-tf", file], MAX_LIST_BYTES, deadline)
			const text = data.toString("utf8")
			const names = isSeven
				? text.split(/\r?\n/).slice(text.split(/\r?\n/).findIndex(line => /^-{10,}$/.test(line.trim())) + 1)
					.filter(line => line.startsWith("Path = ")).map(line => line.slice(7))
				: text.split(/\r?\n/).filter(Boolean)
			return names.filter(safeName).slice(0, MAX_ENTRIES).map(name => ({
				name,
				read: textMember(name) ? () => run(tool,
					isSeven ? ["x", "-so", "-spd", "-y", "--", file, name]
					: isUnzip ? ["-p", file, name] : ["-xOf", file, "--", name], MAX_MEMBER, deadline) : undefined,
			}))
		} catch { /* Try the next local archive reader. */ }
	}
	throw new Error("No compatible local archive reader found, or the archive is corrupt/encrypted. Install libarchive (bsdtar) or 7-Zip on the workstation for this format.")
}
export async function archiveAttachmentPreview(filePath: string): Promise<string> {
	const file = path.resolve(filePath)
	const info = await fs.stat(file)
	if (!info.isFile() || info.size > MAX_ATTACHMENT_BYTES) throw new Error("Archive exceeds attachment size limit")
	const bytes = await fs.readFile(file)
	if (bytes.length > MAX_ATTACHMENT_BYTES) throw new Error("Archive exceeds attachment size limit")
	const name = path.basename(file)
	const deadline = Date.now() + TIME_LIMIT
	let members: Member[]
	try {
		if (/\.(zip|zipx|jar|war|ear)$/i.test(name)) {
			members = zipMembers(bytes)
			if (members.some(m => textMember(m.name) && !m.read)) {
				try { members = await externalMembers(file, deadline) } catch { /* Preserve native ZIP manifest. */ }
			}
		} else if (/\.(gz|gzip|tgz|br)$/i.test(name)) {
			const expanded = /\.br$/i.test(name)
				? brotliDecompressSync(bytes, { maxOutputLength: MAX_EXPANDED })
				: gunzipSync(bytes, { maxOutputLength: MAX_EXPANDED })
			const inner = /\.tgz$/i.test(name) ? name.replace(/\.tgz$/i, ".tar") : name.replace(/\.(gz|gzip|br)$/i, "")
			members = /\.tar$/i.test(inner) ? tarMembers(expanded) : [{ name: inner, singleStream: true, read: async () => expanded.subarray(0, MAX_MEMBER) }]
		} else if (/\.tar$/i.test(name)) {
			members = tarMembers(bytes)
		} else {
			members = await externalMembers(file, deadline)
		}
	} catch (error) {
		if (!/\.(zip|zipx|jar|war|ear|tar|gz|gzip|tgz|br)$/i.test(name)) throw error
		members = await externalMembers(file, deadline)
	}
	const unique = [...new Map(members.filter(member => safeName(member.name)).map(member => [member.name, member])).values()]
	let output = "Archive attachment: " + JSON.stringify(name) + "\nRead-only manifest (up to " + MAX_ENTRIES + " safe entries):\n" +
		unique.map(member => JSON.stringify(member.name)).join("\n") + "\n\n"
	let attempted = 0, included = 0
	for (const member of unique) {
		if (Date.now() >= deadline || attempted >= MAX_READ || Buffer.byteLength(output) >= MAX_OUTPUT) break
		if (!member.read || (!member.singleStream && !textMember(member.name))) continue
		attempted++
		try {
			const data = await member.read()
			if (await isBinaryFile(data)) continue
			const remaining = MAX_OUTPUT - Buffer.byteLength(output)
			if (remaining <= 256) break
			const excerpt = data.subarray(0, Math.min(remaining - 256, MAX_MEMBER)).toString("utf8")
			output += "\n--- Member: " + JSON.stringify(member.name) + " ---\n" + excerpt + "\n"
			included++
		} catch { /* Encrypted, corrupt or oversized members are not decoded. */ }
	}
	return output + "\n[Archive preview: " + included + " text members included; other entries may be binary, encrypted, unsupported, omitted or over the preview budget. Original archive remains intact. No members were executed or extracted to disk.]"
}
