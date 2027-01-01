// Session-scoped persistent goals and deliverable manifest.
// Inspired by DeepSeek's goal and present capability contracts. This stores
// explicit state only; it does not schedule new model rounds or execute work.
import { createTool, type AgentTool } from "@rimeforge/shared"
import { createHash, randomUUID } from "node:crypto"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { isWithinRoot } from "./rimeforge-navigation-tools"

type Phase = "active" | "paused" | "completed" | "blocked"
type Goal = { id: string; revision: number; objective: string; phase: Phase; evidence: string; updatedAt: number }
type Deliverable = { file: string; description: string; size: number }
type State = { goal: Goal | null; deliverables: Deliverable[] }
const MAX_STATE_BYTES = 128 * 1024

export class HarnessSessionState {
	constructor(private readonly cwd: string, private readonly directory = path.join(os.homedir(), ".rimeforge", "harness", "sessions")) {}
	private async key(session: string | undefined) {
		if (!session || typeof session !== "string" || session.length > 512) throw new Error("A live session identity is required")
		const root = await fs.realpath(this.cwd)
		return path.join(this.directory, createHash("sha256").update(JSON.stringify([root, session])).digest("hex") + ".json")
	}
	private async readFile(file: string): Promise<State> {
		try {
			const stat = await fs.lstat(file)
			if (!stat.isFile() || stat.size > MAX_STATE_BYTES) throw new Error("Invalid session state file")
			const bytes = await fs.readFile(file)
			if (bytes.length > MAX_STATE_BYTES) throw new Error("Session state exceeds size limit")
			const state = JSON.parse(bytes.toString("utf8")) as State
			if (!state || !Array.isArray(state.deliverables) || !("goal" in state)) throw new Error("Invalid session state")
			return state
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "ENOENT") return { goal: null, deliverables: [] }
			throw error
		}
	}
	async read(session: string | undefined) { return this.readFile(await this.key(session)) }
	async change(session: string | undefined, apply: (state: State) => State): Promise<State> {
		const file = await this.key(session)
		await fs.mkdir(this.directory, { recursive: true, mode: 0o700 })
		const lockPath = file + ".lock"
		let lock: Awaited<ReturnType<typeof fs.open>>
		try { lock = await fs.open(lockPath, "wx", 0o600) } catch { throw new Error("Session record is busy; retry after the existing update completes") }
		const temp = file + "." + randomUUID() + ".tmp"
		try {
			const next = apply(await this.readFile(file))
			const data = Buffer.from(JSON.stringify(next))
			if (data.length > MAX_STATE_BYTES) throw new Error("Session state exceeds size limit")
			await fs.writeFile(temp, data, { flag: "wx", mode: 0o600 })
			await fs.rename(temp, file)
			return next
		} finally {
			await fs.rm(temp, { force: true }).catch(() => {})
			await lock.close().catch(() => {})
			await fs.unlink(lockPath).catch(() => {})
		}
	}
	async create(session: string | undefined, objective: string) {
		if (typeof objective !== "string" || !objective.trim() || objective.length > 4000) throw new Error("Provide an objective of 1–4000 characters")
		return this.change(session, state => {
			if (state.goal && (state.goal.phase === "active" || state.goal.phase === "paused")) throw new Error("An active or paused goal already exists; update that goal first")
			return { ...state, goal: { id: randomUUID(), revision: 1, objective: objective.trim(), phase: "active", evidence: "", updatedAt: Date.now() } }
		})
	}
	async update(session: string | undefined, input: { id: string; revision: number; phase: Phase; evidence?: string }) {
		if (!input || !["active", "paused", "completed", "blocked"].includes(input.phase) || !Number.isSafeInteger(input.revision)) throw new Error("Invalid goal update")
		const evidence = input.evidence ?? ""
		if (typeof evidence !== "string" || evidence.length > 4000) throw new Error("Invalid evidence")
		if ((input.phase === "completed" || input.phase === "blocked") && !evidence.trim()) throw new Error("Completion or blocking requires concrete evidence")
		return this.change(session, state => {
			const goal = state.goal
			if (!goal || goal.id !== input.id || goal.revision !== input.revision) throw new Error("Goal has changed; read the latest revision")
			if (goal.phase === "completed" || goal.phase === "blocked") throw new Error("Terminal goal; create a new goal with user approval")
			return { ...state, goal: { ...goal, revision: goal.revision + 1, phase: input.phase, evidence, updatedAt: Date.now() } }
		})
	}
	async present(session: string | undefined, files: { file: string; description: string }[]) {
		if (!Array.isArray(files) || files.length < 1 || files.length > 20) throw new Error("Select 1–20 deliverable files")
		const root = await fs.realpath(this.cwd)
		const entries: Deliverable[] = []
		for (const item of files) {
			if (!item || typeof item.file !== "string" || !item.file || item.file.length > 4096 ||
				typeof item.description !== "string" || item.description.length > 300) throw new Error("Invalid deliverable")
			const candidate = path.resolve(root, item.file)
			if (!isWithinRoot(root, candidate)) throw new Error("Deliverable outside workspace")
			const canonical = await fs.realpath(candidate)
			if (!isWithinRoot(root, canonical)) throw new Error("Deliverable outside workspace")
			const stat = await fs.stat(canonical)
			if (!stat.isFile()) throw new Error("Deliverables must be files")
			entries.push({ file: path.relative(root, canonical), description: item.description, size: stat.size })
		}
		return this.change(session, state => ({ ...state, deliverables: [...new Map(entries.map(row => [row.file, row])).values()] }))
	}
}

export function createGoalTools(cwd: string): AgentTool[] {
	const state = new HarnessSessionState(cwd)
	const note = "Goal tracking only; no background scheduling or automatic continuation. Completion evidence is agent-reported, not independently verified."
	return [
		createTool<{ objective: string }, unknown>({
			name: "create_goal",
			description: "Record a persistent goal for this session only when the user explicitly requests ongoing goal tracking. User approval is required; this does not start an autonomous run.",
			inputSchema: { type: "object", required: ["objective"], additionalProperties: false, properties: { objective: { type: "string", minLength: 1, maxLength: 4000 } } },
			retryable: false,
			execute: async (input, ctx) => {
				if (ctx.signal?.aborted) throw new Error("Operation aborted")
				return { ...(await state.create(ctx.sessionId, input.objective)), note }
			},
		}) as unknown as AgentTool,
		createTool<Record<string, never>, unknown>({
			name: "get_goal",
			description: "Read the persistent goal and most recent deliverables for the current session. No access to other sessions.",
			inputSchema: { type: "object", additionalProperties: false, properties: {} },
			retryable: false,
			execute: async (_, ctx) => ({ ...(await state.read(ctx.sessionId)), note }),
		}) as unknown as AgentTool,
		createTool<{ id: string; revision: number; phase: Phase; evidence?: string }, unknown>({
			name: "update_goal",
			description: "Update this session's goal with a revision check and explicit user approval. Report actual evidence for completion or a concrete blocker.",
			inputSchema: {
				type: "object", required: ["id", "revision", "phase"], additionalProperties: false,
				properties: { id: { type: "string" }, revision: { type: "integer", minimum: 1 }, phase: { type: "string", enum: ["active", "paused", "completed", "blocked"] }, evidence: { type: "string", maxLength: 4000 } },
			},
			retryable: false,
			execute: async (input, ctx) => {
				if (ctx.signal?.aborted) throw new Error("Operation aborted")
				return { ...(await state.update(ctx.sessionId, input)), note }
			},
		}) as unknown as AgentTool,
		createTool<{ files: { file: string; description: string }[] }, unknown>({
			name: "present",
			description: "Record the final deliverable file paths and descriptions for the current session. Files must already exist inside this workspace. Does not publish, upload, open or modify the files.",
			inputSchema: {
				type: "object", required: ["files"], additionalProperties: false,
				properties: { files: { type: "array", minItems: 1, maxItems: 20, items: { type: "object", required: ["file", "description"], additionalProperties: false, properties: { file: { type: "string" }, description: { type: "string", maxLength: 300 } } } } },
			},
			retryable: false,
			execute: async (input, ctx) => {
				if (ctx.signal?.aborted) throw new Error("Operation aborted")
				return { deliverables: (await state.present(ctx.sessionId, input.files)).deliverables, note: "Paths are recorded, not uploaded. Existence was checked, quality was not." }
			},
		}) as unknown as AgentTool,
	]
}
