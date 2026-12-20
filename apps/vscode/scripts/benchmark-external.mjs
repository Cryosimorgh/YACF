// Offline bridge. No downloaded code or candidate programs are executed.
import { readFileSync } from "node:fs"
import { ARMS, summarize } from "../src/shared/ClarifyBenchmark.ts"
const [mode, suite, path] = process.argv.slice(2)
if (!["swe-bench-verified", "livecodebench", "aider-polyglot"].includes(suite) || !path)
	throw Error("Expected tasks|scores, suite and JSONL path")
const rows = readFileSync(path, "utf8")
	.trim()
	.split(/\r?\n/)
	.map((line) => JSON.parse(line))
function text(value) {
	if (typeof value !== "string" || !value.trim()) throw Error("Missing task ID, model or prompt")
	return value
}
if (mode === "tasks") {
	const seen = new Set()
	for (const row of rows) {
		const [id, prompt] =
			suite === "swe-bench-verified"
				? [row.instance_id, row.problem_statement]
				: suite === "livecodebench"
					? [row.question_id, row.question_content]
					: [row.exercise, row.instructions]
		const fixture = text(String(id ?? ""))
		if (seen.has(fixture)) throw Error("Duplicate task")
		seen.add(fixture)
		console.log(JSON.stringify({ suite, fixture, prompt: text(prompt), starter: row.starter_code ?? "", arms: ARMS }))
	}
} else if (mode === "scores") {
	const seen = new Set(),
		models = new Set(),
		tasks = new Set()
	let repeats = 0
	const trials = rows.map((row) => {
		const { model, fixture, arm, repeat, passed } = row
		text(model)
		text(fixture)
		if (
			row.suite !== suite ||
			!ARMS.includes(arm) ||
			!Number.isSafeInteger(repeat) ||
			repeat < 1 ||
			typeof passed !== "boolean"
		)
			throw Error("Invalid external outcome")
		const key = JSON.stringify([model, fixture, arm, repeat])
		if (seen.has(key)) throw Error("Duplicate external outcome")
		seen.add(key)
		models.add(model)
		tasks.add(fixture)
		repeats = Math.max(repeats, repeat)
		return {
			model,
			fixture: "external/" + fixture,
			arm,
			repeat,
			checks: [{ name: suite, pass: passed }],
			calls: [],
			original: "",
			research: arm === "clarify+research" ? text(row.evidenceRef) : undefined,
		}
	})
	const total = models.size * tasks.size * repeats * ARMS.length
	if (total !== trials.length || repeats < 2) throw Error("Require complete paired outcomes for at least two repeats")
	const summary = summarize({ status: "completed", models: [...models], trials, total, repeats, seed: 1 })
	console.log(
		JSON.stringify(
			{
				suite,
				source: "User-supplied external harness outcomes",
				summary: summary.map(
					({ model, arm, trials, exact, pairedDelta, pairs, distinct, interval, wins, ties, losses }) => ({
						model,
						arm,
						trials,
						exact,
						pairedDelta,
						pairs,
						distinct,
						interval,
						wins,
						ties,
						losses,
					}),
				),
			},
			null,
			2,
		),
	)
} else throw Error("Expected tasks or scores")
