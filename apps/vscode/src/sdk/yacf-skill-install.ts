// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { constants } from "node:fs"
import fs from "node:fs/promises"
import path from "node:path"
import { hasRequestedEnabledState, parseYamlFrontmatter } from "@core/context/instructions/user-instructions/frontmatter"
import { updateSkillMarkdownDisabledState } from "@core/context/instructions/user-instructions/skills"

const MAX_BYTES = 32 * 1024 * 1024
const MAX_FILES = 1000
const MAX_MANIFEST = 256 * 1024

/** Install one local Agent Skills directory, without executing any bundled scripts. */
export async function installSkillFolder(sourcePath: string, targetRoot: string): Promise<string> {
	const source = path.resolve(sourcePath.trim())
	if (!sourcePath.trim() || !path.isAbsolute(sourcePath.trim())) throw new Error("Enter the absolute path to a skill folder or SKILL.md.")
	const stat = await fs.lstat(source)
	if (stat.isSymbolicLink()) throw new Error("Symbolic link sources are not supported.")
	const folder = stat.isFile() && path.basename(source) === "SKILL.md" ? path.dirname(source) : source
	const folderStat = await fs.lstat(folder)
	if (!folderStat.isDirectory() || folderStat.isSymbolicLink()) throw new Error("Choose a folder containing SKILL.md.")
	const manifestPath = path.join(folder, "SKILL.md")
	const manifestStat = await fs.lstat(manifestPath)
	if (!manifestStat.isFile() || manifestStat.isSymbolicLink() || manifestStat.size > MAX_MANIFEST) throw new Error("Invalid or oversized SKILL.md.")
	const markdown = await fs.readFile(manifestPath, "utf8")
	const { data, body, hadFrontmatter, parseError } = parseYamlFrontmatter(markdown)
	const name = data.name
	if (!hadFrontmatter || parseError || typeof name !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || name.length > 64 ||
		typeof data.description !== "string" || !data.description.trim() || data.description.length > 1024 || !body.trim()) {
		throw new Error("SKILL.md requires a valid lowercase hyphenated name, description and instructions.")
	}
	// Windows device names must not be interpreted as files.
	if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name)) throw new Error("Reserved skill name.")
	const disabled = updateSkillMarkdownDisabledState(markdown, false)
	if (!hasRequestedEnabledState(disabled, false, "skill")) throw new Error("Could not safely disable imported skill for review.")
	const realFolder = await fs.realpath(folder)
	const root = await fs.realpath(targetRoot)
	const destination = path.join(root, name)
	const relative = path.relative(realFolder, destination)
	if (relative === "" || (!relative.startsWith(".." + path.sep) && relative !== ".." && !path.isAbsolute(relative))) {
		throw new Error("The installation destination must not be inside the source folder.")
	}
	// Validate the complete tree before creating the destination. Skip VCS metadata.
	const files: Array<{ source: string; relative: string }> = []
	let totalBytes = 0
	let entries = 0
	async function scan(dir: string, prefix = ""): Promise<void> {
		for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
			if (entry.name === ".git") continue
			if (++entries > MAX_FILES) throw new Error("Skill exceeds the installation entry limit.")
			const full = path.join(dir, entry.name)
			const rel = path.join(prefix, entry.name)
			const info = await fs.lstat(full)
			if (info.isSymbolicLink()) throw new Error("Skill bundles must not contain symbolic links.")
			if (info.isDirectory()) {
				await scan(full, rel)
			} else if (info.isFile()) {
				totalBytes += info.size
				if (totalBytes > MAX_BYTES) throw new Error("Skill exceeds the 32 MiB installation limit.")
				if (rel !== "SKILL.md") files.push({ source: full, relative: rel })
			} else {
				throw new Error("Skill contains an unsupported special file.")
			}
		}
	}
	await scan(realFolder)
	// mkdir is exclusive: never overwrite an installed skill.
	await fs.mkdir(destination)
	try {
		for (const file of files) {
			const target = path.join(destination, file.relative)
			await fs.mkdir(path.dirname(target), { recursive: true })
			await fs.copyFile(file.source, target, constants.COPYFILE_EXCL)
		}
		// Publish the disabled manifest last so discovery cannot activate a partial bundle.
		await fs.writeFile(path.join(destination, "SKILL.md"), disabled, { encoding: "utf8", flag: "wx" })
		return path.join(destination, "SKILL.md")
	} catch (error) {
		await fs.rm(destination, { recursive: true, force: true })
		throw error
	}
}
