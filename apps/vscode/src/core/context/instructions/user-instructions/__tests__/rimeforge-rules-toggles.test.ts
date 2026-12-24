import { describe, it } from "bun:test"
import { expect } from "chai"
import fs from "fs/promises"
import os from "os"
import path from "path"
import type { Controller } from "@/core/controller"
import { refreshRimeforgeRulesToggles } from "../rimeforge-rules"

/**
 * Minimal Controller stub: refreshRimeforgeRulesToggles only touches the
 * stateManager toggle accessors.
 */
function makeControllerStub(initial: {
	globalRimeforgeRulesToggles?: Record<string, boolean>
	localRimeforgeRulesToggles?: Record<string, boolean>
}) {
	const globalState = new Map<string, unknown>([["globalRimeforgeRulesToggles", initial.globalRimeforgeRulesToggles ?? {}]])
	const workspaceState = new Map<string, unknown>([["localRimeforgeRulesToggles", initial.localRimeforgeRulesToggles ?? {}]])
	const controller = {
		stateManager: {
			getGlobalSettingsKey: (key: string) => globalState.get(key) ?? {},
			getGlobalStateKey: (key: string) => globalState.get(key),
			getWorkspaceStateKey: (key: string) => workspaceState.get(key) ?? {},
			setGlobalState: (key: string, value: unknown) => globalState.set(key, value),
			setWorkspaceState: (key: string, value: unknown) => workspaceState.set(key, value),
		},
	}
	return controller as unknown as Controller
}

describe("refreshRimeforgeRulesToggles workspace layouts", () => {
	it("discovers rules in both .rimeforgerules and .rimeforge/rules", async () => {
		const workspace = await fs.mkdtemp(path.join(os.tmpdir(), "rimeforge-rules-layouts-"))
		try {
			const legacyDir = path.join(workspace, ".rimeforgerules")
			const rimeforgeRulesDir = path.join(workspace, ".rimeforge", "rules")
			await fs.mkdir(legacyDir, { recursive: true })
			await fs.mkdir(rimeforgeRulesDir, { recursive: true })
			await fs.writeFile(path.join(legacyDir, "legacy-rule.md"), "Legacy layout rule")
			await fs.writeFile(path.join(rimeforgeRulesDir, "new-rule.md"), "New layout rule")

			const controller = makeControllerStub({})
			const { localToggles } = await refreshRimeforgeRulesToggles(controller, workspace)

			expect(localToggles).to.have.property(path.join(legacyDir, "legacy-rule.md"), true)
			expect(localToggles).to.have.property(path.join(rimeforgeRulesDir, "new-rule.md"), true)
		} finally {
			await fs.rm(workspace, { recursive: true, force: true })
		}
	})

	it("discovers .rimeforge/rules rules when no .rimeforgerules directory exists", async () => {
		const workspace = await fs.mkdtemp(path.join(os.tmpdir(), "rimeforge-rules-newonly-"))
		try {
			const rimeforgeRulesDir = path.join(workspace, ".rimeforge", "rules")
			await fs.mkdir(rimeforgeRulesDir, { recursive: true })
			await fs.writeFile(path.join(rimeforgeRulesDir, "only-rule.md"), "Only .rimeforge/rules layout")

			const controller = makeControllerStub({})
			const { localToggles } = await refreshRimeforgeRulesToggles(controller, workspace)

			expect(localToggles).to.deep.equal({
				[path.join(rimeforgeRulesDir, "only-rule.md")]: true,
			})
		} finally {
			await fs.rm(workspace, { recursive: true, force: true })
		}
	})

	it("preserves disabled toggles per layout and prunes deleted files", async () => {
		const workspace = await fs.mkdtemp(path.join(os.tmpdir(), "rimeforge-rules-toggles-"))
		try {
			const legacyDir = path.join(workspace, ".rimeforgerules")
			const rimeforgeRulesDir = path.join(workspace, ".rimeforge", "rules")
			await fs.mkdir(legacyDir, { recursive: true })
			await fs.mkdir(rimeforgeRulesDir, { recursive: true })
			const legacyRule = path.join(legacyDir, "a.md")
			const newRule = path.join(rimeforgeRulesDir, "b.md")
			// Disabled rules carry `disabled: true`, which is what the SDK loader
			// and the panel read.
			await fs.writeFile(legacyRule, "---\ndisabled: true\n---\nA")
			await fs.writeFile(newRule, "---\ndisabled: true\n---\nB")

			const controller = makeControllerStub({
				localRimeforgeRulesToggles: {
					[legacyRule]: false,
					[newRule]: false,
					[path.join(rimeforgeRulesDir, "deleted.md")]: true,
				},
			})
			const { localToggles } = await refreshRimeforgeRulesToggles(controller, workspace)

			expect(localToggles).to.deep.equal({
				[legacyRule]: false,
				[newRule]: false,
			})
		} finally {
			await fs.rm(workspace, { recursive: true, force: true })
		}
	})

	it("still excludes .rimeforgerules workflows/hooks/skills sub-directories", async () => {
		const workspace = await fs.mkdtemp(path.join(os.tmpdir(), "rimeforge-rules-excl-"))
		try {
			const legacyDir = path.join(workspace, ".rimeforgerules")
			await fs.mkdir(path.join(legacyDir, "workflows"), { recursive: true })
			await fs.mkdir(path.join(legacyDir, "hooks"), { recursive: true })
			await fs.writeFile(path.join(legacyDir, "rule.md"), "Rule")
			await fs.writeFile(path.join(legacyDir, "workflows", "flow.md"), "Workflow")
			await fs.writeFile(path.join(legacyDir, "hooks", "hook.sh"), "#!/bin/sh")

			const controller = makeControllerStub({})
			const { localToggles } = await refreshRimeforgeRulesToggles(controller, workspace)

			expect(localToggles).to.deep.equal({
				[path.join(legacyDir, "rule.md")]: true,
			})
		} finally {
			await fs.rm(workspace, { recursive: true, force: true })
		}
	})
})
