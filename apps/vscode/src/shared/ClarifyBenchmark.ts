// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
export const FIXTURE_COUNT = 5
export const ARMS = ["raw", "generic", "clarify", "clarify+research"] as const
export type Arm = (typeof ARMS)[number]
export type Check = { name: string; pass: boolean }
export type Usage = { input: number | null; output: number | null }
export type Call = { text: string; usage: Usage; ms: number; finishReason?: string }
export type ModelCall = (system: string, data: unknown, phase: "prepare" | "answer" | "judge", format?: unknown) => Promise<Call>
export type Trial = {
	model: string
	fixture: string
	repeat: number
	arm: Arm
	original: string
	applied?: Record<string, string>
	elapsedMs?: number
	starter?: Record<string, string>
	initialAnswer?: string
	repairAnswer?: string
	outputIssue?: string
	normalized?: boolean
	smokeChecks?: Check[]
	researchError?: string
	prompt?: string
	questions?: string[]
	clarificationNotice?: string
	finalPrompt?: string
	criteria?: string[]
	answer?: string
	research?: string
	queries?: { projectQuery: string; solutionQuery: string }
	checks: Check[]
	fidelity?: { checks: Check[]; explanation: string }
	evaluation?: { checks: Check[]; explanation: string }
	calls: {
		request?: { system: string; data: unknown; format?: unknown }
		response?: string
		phase: "prepare" | "answer" | "judge"
		usage: Usage
		ms: number
		finishReason?: string
	}[]
	error?: string
	judgeError?: string
}
export type Report = {
	schema: 2 | 3
	seed?: number
	suiteHash?: string
	judgeWarning?: string
	created: string
	status: "running" | "completed" | "cancelled"
	repeats: number
	total: number
	judge: string
	models: string[]
	trials: Trial[]
	settings: { temperature: number; outputLimit: number; research: string; scope: string }
}
export const rate = (checks: Check[]) => (checks.length ? checks.filter((x) => x.pass).length / checks.length : null)
export function randomStream(seed: number) {
	let state = seed >>> 0
	return () => {
		state = (Math.imul(1664525, state) + 1013904223) >>> 0
		return state / 4294967296
	}
}
export function shuffledArms(random: () => number) {
	const result = [...ARMS]
	for (let i = result.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1))
		;[result[i], result[j]] = [result[j], result[i]]
	}
	return result
}
// Bootstrap task means. Repeated attempts on the same task are correlated.
export function taskInterval(values: number[], seed: number) {
	if (values.length < 5) return null
	const random = randomStream(seed)
	const sample = Array.from(
		{ length: 4000 },
		() => values.reduce((sum) => sum + values[Math.floor(random() * values.length)], 0) / values.length,
	).sort((a, b) => a - b)
	return [sample[99], sample[3899]]
}
export function family(id: string) {
	return /qwen|llama|mistral|gemma|gemini|claude|deepseek|gpt|phi-|glm-|grok/i.exec(id)?.[0].toLowerCase()
}
export function summarize(report: Report) {
	return report.models.flatMap((model) =>
		ARMS.map((arm) => {
			const rows = report.trials.filter((t) => t.model === model && t.arm === arm)
			const scored = rows.filter((t) => arm !== "clarify+research" || !!t.research)
			const mean = (values: (number | null | undefined)[]) => {
				const v = values.filter((x): x is number => typeof x === "number")
				return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null
			}
			const tokens = (phase: "prepare" | "answer" | "judge") => {
				const calls = rows.flatMap((t) => t.calls.filter((c) => c.phase === phase))
				const known = calls.filter((c) => c.usage.input !== null && c.usage.output !== null)
				return {
					input: known.reduce((n, c) => n + c.usage.input!, 0),
					output: known.reduce((n, c) => n + c.usage.output!, 0),
					known: known.length,
					calls: calls.length,
				}
			}
			const paired = rows
				.filter((r) => r.arm !== "raw" && (r.arm !== "clarify+research" || !!r.research))
				.map(
					(r) =>
						[
							r,
							report.trials.find(
								(b) => b.model === model && b.arm === "raw" && b.fixture === r.fixture && b.repeat === r.repeat,
							),
						] as const,
				)
				.filter(([a, b]) => !!b && a.fixture !== "custom" && b.fixture !== "custom")
			const deltas = paired.map(([a, b]) => (rate(a.checks) ?? 0) - (rate(b!.checks) ?? 0))
			const tasks = new Map<string, number[]>()
			paired.forEach(([row], i) => {
				const list = tasks.get(row.fixture) ?? []
				list.push(deltas[i])
				tasks.set(row.fixture, list)
			})
			const taskMeans = [...tasks.values()].map((list) => mean(list)!)
			const complete =
				report.status === "completed" &&
				report.trials.length === report.total &&
				paired.length === report.total / report.models.length / ARMS.length &&
				[...tasks.values()].every((list) => list.length === report.repeats)
			const usage = rows.flatMap((t) => t.calls.filter((c) => c.phase !== "judge"))
			const cost = usage.reduce((sum, c) => sum + (c.usage.input ?? 0) + (c.usage.output ?? 0), 0)
			const solves = rows.filter(
				(t) => t.checks.length && t.checks.every((c) => c.pass) && (arm !== "clarify+research" || t.research),
			).length
			return {
				pairs: paired.length,
				distinct: tasks.size,
				interval: complete ? taskInterval(taskMeans, report.seed ?? 1) : null,
				regressionRate: deltas.length ? deltas.filter((d) => d < 0).length / deltas.length : null,
				tokensPerSolve:
					solves && usage.length && usage.every((c) => c.usage.input !== null && c.usage.output !== null)
						? Math.round(cost / solves)
						: null,
				unchanged: rows.filter((t) => t.prompt === t.original).length,
				model,
				arm,
				trials: rows.length,
				failures: rows.filter((t) => t.error).length,
				researchFailures: rows.filter((t) => t.arm === "clarify+research" && !t.research).length,
				researchExact: mean(
					rows
						.filter((t) => t.research && t.fixture !== "custom")
						.map((t) => (t.checks.length && t.checks.every((c) => c.pass) ? 1 : 0)),
				),
				judgeFailures: rows.filter((t) => t.judgeError).length,
				scored: scored.length,
				objective: mean(scored.map((t) => (t.fixture === "custom" ? null : (rate(t.checks) ?? 0)))),
				exact: mean(
					scored
						.filter((t) => t.fixture !== "custom")
						.map((t) => (t.checks.length && t.checks.every((c) => c.pass) ? 1 : 0)),
				),
				intentCoverage: scored.filter((t) => t.fidelity).length,
				answerCoverage: scored.filter((t) => t.evaluation).length,
				fidelity: mean(scored.map((t) => t.fidelity && rate(t.fidelity.checks))),
				judge: mean(scored.map((t) => t.evaluation && rate(t.evaluation.checks))),
				pairedDelta: mean(deltas),
				wins: deltas.filter((d) => d > 0).length,
				ties: deltas.filter((d) => d === 0).length,
				losses: deltas.filter((d) => d < 0).length,
				tokens: { prepare: tokens("prepare"), answer: tokens("answer"), judge: tokens("judge") },
				meanMs: mean(rows.map((t) => t.calls.filter((c) => c.phase !== "judge").reduce((sum, c) => sum + c.ms, 0))),
			}
		}),
	)
}
