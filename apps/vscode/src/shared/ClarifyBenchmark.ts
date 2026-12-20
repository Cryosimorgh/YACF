// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
export const FIXTURE_COUNT = 4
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
	starter?: Record<string, string>
	initialAnswer?: string
	repairAnswer?: string
	outputIssue?: string
	normalized?: boolean
	smokeChecks?: Check[]
	researchError?: string
	prompt?: string
	finalPrompt?: string
	criteria?: string[]
	answer?: string
	research?: string
	queries?: { projectQuery: string; solutionQuery: string }
	checks: Check[]
	fidelity?: { checks: Check[]; explanation: string }
	evaluation?: { checks: Check[]; explanation: string }
	calls: { phase: "prepare" | "answer" | "judge"; usage: Usage; ms: number; finishReason?: string }[]
	error?: string
	judgeError?: string
}
export type Report = {
	schema: 2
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
export function summarize(report: Report) {
	return report.models.flatMap((model) =>
		ARMS.map((arm) => {
			const rows = report.trials.filter((t) => t.model === model && t.arm === arm)
			const scored = rows.filter((t) => arm !== "clarify+research" || !!t.research)
			const mean = (values: (number | null | undefined)[]) => {
				const v = values.filter((x): x is number => typeof x === "number")
				return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null
			}
			const tokens = (phase: "prepare" | "answer" | "judge", format?: unknown) => {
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
			return {
				model,
				arm,
				trials: rows.length,
				failures: rows.filter((t) => t.error).length,
				researchFailures: rows.filter((t) => t.arm === "clarify+research" && !t.research).length,
				researchExact: mean(
					rows
						.filter((t) => t.research && t.checks.length)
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
