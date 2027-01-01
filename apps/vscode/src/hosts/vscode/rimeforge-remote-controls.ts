// The remote client consumes a versioned descriptor list, not a copy of desktop settings.

import { createHash } from "node:crypto"
import { isModelToolEnabledGlobally } from "@rimeforge/core"
import { EmptyRequest } from "@shared/proto/rimeforge/common"
import { ToggleSkillRequest } from "@shared/proto/rimeforge/file"
import { YacfProfileRequest } from "@shared/proto/rimeforge/models"
import { AutoApprovalSettingsRequest, UpdateSettingsRequest } from "@shared/proto/rimeforge/state"
import { refreshSkills } from "../../core/controller/file/refreshSkills"
import { toggleSkill } from "../../core/controller/file/toggleSkill"
import { manageYacfProfiles } from "../../core/controller/models/manageYacfProfiles"
import { updateAutoApprovalSettings } from "../../core/controller/state/updateAutoApprovalSettings"
import { updateSettings } from "../../core/controller/state/updateSettings"
import { getAvailableBranches } from "../../core/controller/worktree/getAvailableBranches"
import type { Controller } from "../../sdk/SdkController"
import { YACF_REASONING_EFFORTS } from "../../sdk/yacf-profile-policy"
import { YACF_REASONING_STYLES } from "../../sdk/yacf-reasoning-style"

type Value = boolean | string
type Option = { value: string; label: string }
type Control = {
	id: string
	label: string
	group: string
	type: "toggle" | "select" | "action"
	value?: Value
	options?: Option[]
	note?: string
}
const approvalKeys = ["readFiles", "editFiles", "executeSafeCommands", "executeAllCommands", "useBrowser", "useMcp"] as const
const settingsKeys = [
	"hooksEnabled",
	"subagentsEnabled",
	"enableCheckpointsSetting",
	"backgroundEditEnabled",
	"multiRootEnabled",
	"terminalReuseEnabled",
	"worktreesEnabled",
] as const
const labels: Record<string, string> = {
	hooksEnabled: "Hooks",
	subagentsEnabled: "Subagents",
	enableCheckpointsSetting: "Checkpoints",
	backgroundEditEnabled: "Background edits",
	multiRootEnabled: "Multi-root",
	terminalReuseEnabled: "Terminal reuse",
	worktreesEnabled: "Worktrees",
	readFiles: "Read files",
	editFiles: "Edit files",
	executeSafeCommands: "Safe commands",
	executeAllCommands: "All commands",
	useBrowser: "Browser",
	useMcp: "MCP tools",
}
const choices = (values: readonly string[]) => values.map((value) => ({ value, label: value }))
export class RemoteControls {
	private gitBranch = ""
	private skills = new Map<string, { path: string; isGlobal: boolean }>()
	get pushBranch() {
		return this.gitBranch
	}
	async describe(c: Controller): Promise<Control[]> {
		const state = c.stateManager
		const out: Control[] = [
			{
				id: "webSearch",
				label: "Web search",
				group: "Tools",
				type: "toggle",
				value: isModelToolEnabledGlobally("web_search"),
				note: "Applied when the next session is built",
			},
			{
				id: "mode",
				label: "Execution mode",
				group: "Model",
				type: "select",
				value: state.getGlobalSettingsKey("mode") === "plan" ? "plan" : "act",
				options: choices(["plan", "act"]),
			},
			...settingsKeys.map((key) => ({
				id: "setting." + key,
				label: labels[key],
				group: "Tools & execution",
				type: "toggle" as const,
				value: !!(state.getGlobalSettingsKey as (k: string) => unknown)(key),
			})),
		]
		const approval = state.getGlobalSettingsKey("autoApprovalSettings")
		if (approval)
			for (const key of approvalKeys)
				out.push({
					id: "approval." + key,
					label: labels[key],
					group: "Auto approval",
					type: "toggle",
					value: !!approval.actions[key],
					note: "Allows automatic approval for this tool category",
				})
		const profiles = await manageYacfProfiles(c, YacfProfileRequest.create({ action: "list" }))
		const active = profiles.profiles.find((p) => p.id === profiles.activeId)
		if (profiles.profiles.length)
			out.push({
				id: "profile",
				label: "API profile / model",
				group: "Model",
				type: "select",
				value: profiles.activeId,
				options: profiles.profiles.map((p) => ({ value: p.id, label: p.name + " · " + p.modelId })),
				note: "Changes at the desktop's safe session boundary",
			})
		if (active) {
			out.push({
				id: "effort",
				label: "Reasoning effort",
				group: "Model",
				type: "select",
				value: active.reasoningEffort || "default",
				options: choices(YACF_REASONING_EFFORTS),
			})
			out.push({
				id: "style",
				label: "Reasoning style",
				group: "Model",
				type: "select",
				value: active.reasoningStyle || "native",
				options: choices(YACF_REASONING_STYLES),
			})
		}
		const skills = await refreshSkills(c).catch(() => undefined)
		this.skills.clear()
		if (skills)
			for (const [items, isGlobal] of [
				[skills.globalSkills, true],
				[skills.localSkills, false],
			] as const) {
				for (const skill of items) {
					if (skill.alwaysEnabled) continue
					const id = "skill." + createHash("sha256").update(skill.path).digest("hex")
					this.skills.set(id, { path: skill.path, isGlobal })
					out.push({
						id,
						label: skill.name,
						group: isGlobal ? "Global skills" : "Project skills",
						type: "toggle",
						value: skill.enabled,
						note: skill.description.slice(0, 240),
					})
				}
			}
		const branches = await getAvailableBranches(c, EmptyRequest.create({})).catch(() => undefined)
		const names = branches
			? [
					...new Set([
						branches.currentBranch,
						...branches.localBranches,
						...branches.remoteBranches
							.filter((n) => n.startsWith("origin/") && n !== "origin/HEAD")
							.map((n) => n.slice(7)),
					]),
				].filter(Boolean)
			: []
		out.push({
			id: "git",
			label: "Push to Git when done",
			group: "Git",
			type: "select",
			value: this.gitBranch,
			options: [{ value: "", label: "Off" }, ...choices(names)],
			note: "Applies to prompts sent from Remote. Existing command approvals still apply.",
		})
		out.push(
			{ id: "compact", label: "Compact current chat", group: "Context", type: "action" },
			{
				id: "graphize",
				label: "Graphize project",
				group: "Context",
				type: "action",
				note: "Starts the existing /ingest-project operation as a new task when idle",
			},
		)
		return out
	}
	async apply(c: Controller, id: string, value: unknown) {
		// Only explicitly exposed descriptors can invoke a desktop operation.
		const control = (await this.describe(c)).find((item) => item.id === id)
		if (!control) throw new Error("Unknown or unavailable capability")
		if (control.type === "toggle" && typeof value !== "boolean") throw new Error("Expected boolean")
		if (control.type === "select" && (typeof value !== "string" || !control.options?.some((o) => o.value === value)))
			throw new Error("Invalid selection")
		if (id === "webSearch") {
			await updateSettings(c, UpdateSettingsRequest.create({ webSearchEnabled: !!value }))
			return
		}
		if (id === "mode") {
			if (value !== "plan" && value !== "act") throw new Error("Execution mode is not supported by this desktop version")
			if (!c.canApplyExtensionUpdate()) throw new Error("Wait for current turn to finish before switching mode")
			await c.togglePlanActMode(value)
			return
		}
		if (id.startsWith("setting.")) {
			await updateSettings(c, UpdateSettingsRequest.create({ [id.slice(8)]: value } as any))
			return
		}
		if (id.startsWith("approval.")) {
			const key = id.slice(9)
			const current = c.stateManager.getGlobalSettingsKey("autoApprovalSettings")
			if (!current) throw new Error("Approval settings unavailable")
			await updateAutoApprovalSettings(
				c,
				AutoApprovalSettingsRequest.create({ version: current.version + 1, actions: { [key]: value } as any }),
			)
			return
		}
		if (id === "profile") {
			await manageYacfProfiles(c, YacfProfileRequest.create({ action: "activate", id: String(value) }))
			return
		}
		if (id === "effort" || id === "style") {
			const data = await manageYacfProfiles(c, YacfProfileRequest.create({ action: "list" }))
			await manageYacfProfiles(
				c,
				YacfProfileRequest.create({
					action: id === "effort" ? "setReasoningEffort" : "setReasoningStyle",
					id: data.activeId,
					profile: { [id === "effort" ? "reasoningEffort" : "reasoningStyle"]: String(value) } as any,
				}),
			)
			return
		}
		if (id.startsWith("skill.")) {
			const skill = this.skills.get(id)
			if (!skill || typeof value !== "boolean") throw new Error("Skill unavailable")
			await toggleSkill(c, ToggleSkillRequest.create({ skillPath: skill.path, isGlobal: skill.isGlobal, enabled: value }))
			return
		}
		if (id === "git") {
			this.gitBranch = String(value)
			return
		}
		if (!c.canApplyExtensionUpdate()) throw new Error("Wait for current turn to finish")
		if (id === "compact") {
			await c.compactTask()
			return
		}
		if (id === "graphize") {
			await c.handleTaskCreation("/ingest-project")
			return
		}
		throw new Error("Unsupported capability")
	}
}
