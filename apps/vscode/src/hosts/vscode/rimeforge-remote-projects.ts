import { createHash, randomUUID } from "node:crypto"
import { mkdir, readdir, readFile, realpath, stat, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import path from "node:path"
import * as vscode from "vscode"

const root = path.join(homedir(), ".rimeforge", "remote")
const catalog = path.join(root, "projects")
const key = (p: string) =>
	createHash("sha256")
		.update(process.platform === "win32" ? p.toLowerCase() : p)
		.digest("hex")
type Entry = { id: string; name: string; path: string }
export async function workstationId() {
	await mkdir(root, { recursive: true })
	const file = path.join(root, "workstation-id")
	try {
		await writeFile(file, randomUUID(), { flag: "wx", mode: 0o600 })
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e
	}
	return (await readFile(file, "utf8")).trim()
}
export async function projectCatalog() {
	await mkdir(catalog, { recursive: true })
	for (const folder of vscode.workspace.workspaceFolders ?? []) {
		if (folder.uri.scheme !== "file") continue
		const p = await realpath(folder.uri.fsPath).catch(() => undefined)
		if (!p) continue
		const item = { id: key(p), name: folder.name, path: p }
		try {
			await writeFile(path.join(catalog, item.id + ".json"), JSON.stringify(item), { flag: "wx", mode: 0o600 })
		} catch (e) {
			if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e
		}
	}
	const out: Entry[] = []
	for (const file of (await readdir(catalog)).filter((f) => /^[a-f0-9]{64}\.json$/.test(f)).slice(0, 2000)) {
		try {
			const item = JSON.parse(await readFile(path.join(catalog, file), "utf8")) as Entry
			if (item.id === file.slice(0, -5) && typeof item.path === "string" && typeof item.name === "string") out.push(item)
		} catch {}
	}
	return out
}
export async function openRemoteProject(id: string, requested: string, create: boolean) {
	const entries = await projectCatalog()
	const entry = entries.find((item) => item.id === id)
	let target: string
	if (entry) {
		target = await realpath(entry.path)
	} else {
		// New filesystem paths are explicitly limited to roots approved locally.
		const roots = JSON.parse(await readFile(path.join(root, "project-roots.json"), "utf8")) as unknown
		if (!Array.isArray(roots) || !roots.every((r) => typeof r === "string"))
			throw new Error("Configure project-roots.json on the workstation first")
		if (!path.isAbsolute(requested)) throw new Error("Use an absolute workstation path")
		const parent = await realpath(create ? path.dirname(requested) : requested)
		target = create ? path.join(parent, path.basename(requested)) : parent
		const allowed = await Promise.all(roots.map((r) => realpath(r).catch(() => undefined)))
		if (
			!allowed.some((r) => {
				if (!r) return false
				const rel = path.relative(r, target)
				return rel !== "" && rel !== ".." && !rel.startsWith(".." + path.sep) && !path.isAbsolute(rel)
			})
		)
			throw new Error("Path outside approved project roots")
		if (create) await mkdir(target, { recursive: false })
	}
	if (!(await stat(target)).isDirectory()) throw new Error("Project must be a directory")
	await vscode.commands.executeCommand("vscode.openFolder", vscode.Uri.file(target), { forceNewWindow: true })
}
