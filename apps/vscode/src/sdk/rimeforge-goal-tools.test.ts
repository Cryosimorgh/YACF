import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { beforeEach, afterEach, describe, expect, it } from "vitest"
import { HarnessSessionState, createGoalTools } from "./rimeforge-goal-tools"
import { createNavigationTools, isWithinRoot } from "./rimeforge-navigation-tools"

describe("DeepSeek-inspired harness tools", () => {
	let base: string, root: string, storage: string, state: HarnessSessionState
	beforeEach(async () => {
		base = await fs.mkdtemp(path.join(os.tmpdir(), "rf-harness-"))
		root = path.join(base, "workspace")
		storage = path.join(base, "state")
		await fs.mkdir(root)
		state = new HarnessSessionState(root, storage)
	})
	afterEach(async () => { await fs.rm(base, { force: true, recursive: true }) })
	it("exposes unique tools with explicit schemas", () => {
		const tools = [...createNavigationTools(root), ...createGoalTools(root)]
		expect(tools.map(tool => tool.name)).toEqual(["lsp", "glob", "code_diagnostics", "create_goal", "get_goal", "update_goal", "present"])
		expect(new Set(tools.map(tool => tool.name)).size).toBe(tools.length)
	})
	it("isolates persistent goals across sessions and reloads state", async () => {
		const result = await state.create("a", "Validate application")
		expect(result.goal?.phase).toBe("active")
		expect((await state.read("b")).goal).toBeNull()
		expect((await new HarnessSessionState(root, storage).read("a")).goal).toEqual(result.goal)
		await expect(state.read(undefined)).rejects.toThrow("identity")
	})
	it("checks revisions and requires evidence for terminal updates", async () => {
		const { goal } = await state.create("a", "Validate application")
		if (!goal) throw new Error("goal missing")
		await expect(state.create("a", "Replace goal")).rejects.toThrow("already exists")
		await expect(state.update("a", { id: goal.id, revision: 0, phase: "paused" })).rejects.toThrow("latest revision")
		await expect(state.update("a", { id: goal.id, revision: 1, phase: "completed" })).rejects.toThrow("evidence")
		const completed = await state.update("a", { id: goal.id, revision: 1, phase: "completed", evidence: "Tests ran; output reviewed" })
		expect(completed.goal?.revision).toBe(2)
		await expect(state.update("a", { id: goal.id, revision: 2, phase: "active" })).rejects.toThrow("Terminal goal")
	})
	it("rejects missing files and workspace escapes in deliverables", async () => {
		await fs.writeFile(path.join(root, "report.txt"), "Report")
		await fs.writeFile(path.join(base, "outside.txt"), "Private")
		await expect(state.present("a", [{ file: "../outside.txt", description: "outside" }])).rejects.toThrow("outside workspace")
		await expect(state.present("a", [{ file: "missing.txt", description: "missing" }])).rejects.toThrow()
		expect((await state.present("a", [{ file: "report.txt", description: "Result" }])).deliverables).toEqual([{ file: "report.txt", description: "Result", size: 6 }])
		expect((await state.read("b")).deliverables).toEqual([])
	})
	it("rejects sibling directories with similar names", () => {
		expect(isWithinRoot(root, path.join(root, "a.ts"))).toBe(true)
		expect(isWithinRoot(root, root + "-other")).toBe(false)
		expect(isWithinRoot(root, path.join(root, "..", "a.ts"))).toBe(false)
	})
})
