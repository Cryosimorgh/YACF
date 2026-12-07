// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { installSkillFolder } from "./yacf-skill-install"

describe("YACF skill installation", () => {
	let temp: string
	let source: string
	let root: string
	beforeEach(async () => {
		temp = await fs.mkdtemp(path.join(os.tmpdir(), "yacf-skill-"))
		source = path.join(temp, "source")
		root = path.join(temp, "installed")
		await fs.mkdir(source)
		await fs.mkdir(root)
		await fs.writeFile(path.join(source, "SKILL.md"), "---\nname: test-skill\ndescription: Run checks\n---\nReview changes.\n")
	})
	afterEach(async () => {
		await fs.rm(temp, { recursive: true, force: true })
	})
	it("installs disabled, retains resources, and never overwrites", async () => {
		await fs.mkdir(path.join(source, "references"))
		await fs.writeFile(path.join(source, "references", "guide.md"), "guide")
		const manifest = await installSkillFolder(source, root)
		expect(await fs.readFile(manifest, "utf8")).toContain("disabled: true")
		expect(await fs.readFile(path.join(root, "test-skill", "references", "guide.md"), "utf8")).toBe("guide")
		await expect(installSkillFolder(source, root)).rejects.toThrow()
	})
	it("rejects path traversal in a manifest name", async () => {
		await fs.writeFile(path.join(source, "SKILL.md"), "---\nname: ../escape\ndescription: Bad\n---\nBad\n")
		await expect(installSkillFolder(source, root)).rejects.toThrow()
		expect(await fs.readdir(root)).toEqual([])
	})
	it("rejects a missing manifest and recursive destinations", async () => {
		const nested = path.join(source, "nested")
		await fs.mkdir(nested)
		await expect(installSkillFolder(source, nested)).rejects.toThrow()
		await fs.unlink(path.join(source, "SKILL.md"))
		await expect(installSkillFolder(source, root)).rejects.toThrow()
	})
})
