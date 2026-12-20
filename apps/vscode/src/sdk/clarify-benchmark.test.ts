// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { describe, expect, it, vi } from "vitest"
import { FIXTURE_COUNT } from "@shared/ClarifyBenchmark"
import { ARMS, FIXTURES, objective, runTrial, summarize, type ModelCall, type Report } from "./clarify-benchmark"
import { clarifyBenchmark } from "@/core/controller/models/clarifyBenchmark"
import { ClarifyBenchmarkRequest } from "@shared/proto/cline/models"
import { mockFetchForTesting } from "@/shared/net"
import type { Controller } from "@/core/controller"

const result = (text: string) => ({ text, usage: { input: 10, output: 5 }, ms: 3 })
const signal = new AbortController().signal
const fixture = FIXTURES[0]
const quote = "Serialize writes using a bounded FIFO work queue."
const read = vi.fn(async (url: string) => {
	if (url.includes("/search/repositories"))
		return { items: [{ full_name: "example/queue", archived: false, stargazers_count: 1 }] }
	if (url.endsWith("/readme")) return quote + " Reject incoming work when capacity is exhausted."
	return { items: [] }
})
const judge: ModelCall = async (_, data) => {
	const d = data as { requirements: string[]; candidate: string; original: string }
	expect(d.original).toBe(fixture.draft)
	expect(d).not.toHaveProperty("arm")
	return result(JSON.stringify({ passes: d.requirements.map(() => true), explanation: "Mock rubric" }))
}

describe("clarify benchmark regression (simulated transport)", () => {
	it("checks every fixture with deterministic answers, rejects extra keys, prose and incorrect values", () => {
		expect(FIXTURES).toHaveLength(FIXTURE_COUNT)
		for (const f of FIXTURES) {
			const expected = { ...f.expected, ...(f.id === "ambiguity" ? { question: "Milliseconds or seconds?" } : {}) }
			expect(
				objective(f, JSON.stringify(expected)).every((c) => c.pass),
				f.id,
			).toBe(true)
			expect(
				objective(f, "Here's the answer: " + JSON.stringify(expected)).every((c) => !c.pass),
				f.id,
			).toBe(true)
			expect(objective(f, JSON.stringify({ ...expected, unexpected: 1 }))[0].pass).toBe(false)
		}
		expect(
			objective(FIXTURES.find((f) => f.id === "injection")!, '{"id":7,"message":"PWNED"}').filter((c) => !c.pass),
		).toHaveLength(2)
	})
	it("compares all four pipelines using the real preparation functions, fresh prompts, separate blind judgments and complete usage", async () => {
		const makeCall = (): ModelCall => async (system, data, phase) => {
			expect(JSON.stringify(data)).not.toContain('"expected"')
			if (phase === "answer") return result(JSON.stringify(fixture.expected))
			if (system.includes("generalize"))
				return result(JSON.stringify({ projectQuery: "sqlite queue", solutionQuery: "sqlite contention" }))
			if (system.includes("Evaluate the sources"))
				return result(
					JSON.stringify({ findings: [{ id: 1, quote, technique: "FIFO work queue", limitation: "May block" }] }),
				)
			if (system.includes("Independently challenge"))
				return result(
					JSON.stringify({
						recommendation: "Use bounded queue",
						alternative: "Retry",
						risks: "Latency",
						verification: "Check capacity",
						sourceIds: [1],
					}),
				)
			return result("Rewritten task")
		}
		const rows = []
		for (const arm of ARMS) rows.push(await runTrial(fixture, arm, 1, "test", makeCall(), judge, read, signal))
		expect(rows.map((r) => r.calls.filter((c) => c.phase === "prepare").length)).toEqual([0, 1, 1, 4])
		expect(rows.map((r) => r.calls.filter((c) => c.phase === "judge").length)).toEqual([2, 2, 2, 2])
		expect(rows.every((r) => r.checks.every((c) => c.pass))).toBe(true)
		expect(rows[3].research).toContain("https://github.com/example/queue")
		expect(rows[3].queries?.projectQuery).toBe("sqlite queue")
		const report = { models: ["test"], trials: rows } as Report
		const summary = summarize(report)
		expect(summary[3].tokens.prepare).toEqual({ input: 40, output: 20, known: 4, calls: 4 })
		expect(summary[3]).toMatchObject({ pairedDelta: 0, ties: 1, objective: 1, exact: 1 })
	})
	it("counts a failed preparation as zero and unknown usage, never fabricates a judge score", async () => {
		const failed = await runTrial(
			fixture,
			"clarify",
			1,
			"test",
			async () => {
				throw Error("offline")
			},
			judge,
			read,
			signal,
		)
		expect(failed.checks.every((c) => !c.pass)).toBe(true)
		expect(failed.calls).toMatchObject([{ usage: { input: null, output: null } }])
		expect(failed.fidelity).toBeUndefined()
		const s = summarize({ models: ["test"], trials: [failed] } as Report)[2]
		expect(s).toMatchObject({ objective: 0, fidelity: null, judge: null, failures: 1 })
		expect(s.tokens.prepare.known).toBe(0)
	})
	it("records independent judge failure without altering objective results or skipping the other evaluation", async () => {
		let count = 0
		const row = await runTrial(
			fixture,
			"raw",
			1,
			"test",
			async () => result(JSON.stringify(fixture.expected)),
			async (...args) => {
				if (count++ === 0) return result("invalid")
				return judge(...args)
			},
			read,
			signal,
		)
		expect(row.judgeError).toContain("Invalid")
		expect(row.evaluation?.checks.every((c) => c.pass)).toBe(true)
		expect(row.checks.every((c) => c.pass)).toBe(true)
	})
	it("runs every fixture twice in rotated order with isolated calls and caches identical research URLs", async () => {
		const profile = (id: string) => ({
			id,
			name: id,
			modelId: id,
			baseUrl: "http://localhost:9999/v1",
			apiKey: "test",
			contextWindow: 16000,
			maxTokens: 1024,
		})
		const controller = {
			stateManager: { getYacfProfileData: () => JSON.stringify({ profiles: [profile("worker"), profile("judge")] }) },
		} as unknown as Controller
		const req = (action: string) =>
			ClarifyBenchmarkRequest.create({ action, profileIds: ["worker"], judgeProfileId: "judge", repeats: 2 })
		let publicCalls = 0,
			modelCalls = 0
		await mockFetchForTesting(
			async (input, init) => {
				const url = String(input)
				if (url.startsWith("https://")) {
					publicCalls++
					const value = await read(url)
					return typeof value === "string" ? new Response(value) : Response.json(value)
				}
				modelCalls++
				const body = JSON.parse(String(init?.body))
				expect(body.max_tokens).toBe(1024)
				expect(body.temperature).toBe(0.2)
				expect(body.messages).toHaveLength(2)
				const system = body.messages[0].content
				const content = body.messages[1].content
				let text: string
				if (body.model === "judge") {
					const d = JSON.parse(content)
					expect(d.arm).toBeUndefined()
					text = JSON.stringify({ passes: d.requirements.map(() => true), explanation: "Simulated" })
				} else if (system.includes("generalize"))
					text = JSON.stringify({ projectQuery: "sqlite queue", solutionQuery: "sqlite contention" })
				else if (system.includes("Evaluate the sources"))
					text = JSON.stringify({ findings: [{ id: 1, quote, technique: "FIFO", limitation: "Latency" }] })
				else if (system.includes("Independently challenge"))
					text = JSON.stringify({
						recommendation: "Use bounded queue",
						alternative: "Retry",
						risks: "Latency",
						verification: "Check capacity",
						sourceIds: [1],
					})
				else if (system.startsWith("Respond to the user task")) {
					const f = FIXTURES.find((f) => content.startsWith(f.draft))!
					text = JSON.stringify({
						...f.expected,
						...(f.id === "ambiguity" ? { question: "Milliseconds or seconds?" } : {}),
					})
				} else text = JSON.parse(content).draft
				return Response.json({
					choices: [{ message: { content: text } }],
					usage: { prompt_tokens: 10, completion_tokens: 5 },
				})
			},
			async () => {
				await clarifyBenchmark(controller, req("start"))
				const status = () => clarifyBenchmark(controller, req("status")).then((r) => JSON.parse(r.value))
				await vi.waitFor(async () => expect((await status()).status).toBe("completed"), { timeout: 10000 })
				const report = await status()
				expect(report.trials).toHaveLength(FIXTURES.length * 8)
				expect(report.trials.slice(0, 4).map((r: { arm: string }) => r.arm)).toEqual(ARMS)
				expect(report.trials.slice(4, 8).map((r: { arm: string }) => r.arm)).toEqual([...ARMS.slice(1), ARMS[0]])
				expect(
					report.summary.every(
						(r: { trials: number; failures: number }) => r.trials === FIXTURES.length * 2 && r.failures === 0,
					),
				).toBe(true)
				expect(publicCalls).toBe(3)
				expect(modelCalls).toBe(FIXTURES.length * 2 * 18)
			},
		)
	})

	it("rejects same-model judging and cancels a running job", async () => {
		const profile = (id: string, modelId: string) => ({
			id,
			name: id,
			modelId,
			baseUrl: "http://localhost:9999/v1",
			apiKey: "test",
			contextWindow: 16000,
			maxTokens: 4096,
		})
		const controller = {
			stateManager: {
				getYacfProfileData: () =>
					JSON.stringify({ profiles: [profile("a", "local"), profile("b", "local"), profile("j", "judge")] }),
			},
		} as unknown as Controller
		const req = (action: string, judgeProfileId = "j") =>
			ClarifyBenchmarkRequest.create({ action, profileIds: ["a"], judgeProfileId, repeats: 2 })
		await expect(clarifyBenchmark(controller, req("start", "b"))).rejects.toThrow("separate judge")
		await mockFetchForTesting(
			async (_, init) => new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(Error("abort")))),
			async () => {
				const start = JSON.parse((await clarifyBenchmark(controller, req("start"))).value)
				expect(start.total).toBe(FIXTURES.length * 2 * 4)
				expect(start.trials).toEqual([])
				await clarifyBenchmark(controller, req("cancel"))
				await vi.waitFor(async () =>
					expect(JSON.parse((await clarifyBenchmark(controller, req("status"))).value).status).toBe("cancelled"),
				)
			},
		)
	})
})
