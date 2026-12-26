// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.

import { FIXTURE_COUNT, randomStream, shuffledArms, taskInterval } from "@shared/ClarifyBenchmark"
import { ClarifyBenchmarkRequest } from "@shared/proto/rimeforge/models"
import { describe, expect, it, vi } from "vitest"
import type { Controller } from "@/core/controller"
import { clarifyBenchmark } from "@/core/controller/models/clarifyBenchmark"
import { mockFetchForTesting } from "@/shared/net"
import { ARMS, FIXTURES, type ModelCall, objective, type Report, runTrial, summarize } from "./clarify-benchmark"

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
	it("runs one wrapped JSON patch directly without requesting a destructive repair", async () => {
		const patch = JSON.stringify({ files: fixture.files })
		const wrapped = "Implementation follows\n```json\n" + patch + "\n```"
		const answer = vi.fn(async () => result(wrapped))
		const row = await runTrial(fixture, "raw", 1, "test", answer, judge, read, signal)
		expect(answer).toHaveBeenCalledTimes(1)
		expect(row.normalized).toBe(true)
		expect(row.checks[0].pass).toBe(true)
		expect((await objective(fixture, wrapped + "\n" + wrapped)).every((c) => !c.pass)).toBe(true)
	})
	it("does not judge the starter or invent test failures when repair hits the limit", async () => {
		const answer = vi
			.fn()
			.mockResolvedValueOnce(result("incomplete"))
			.mockResolvedValueOnce({ ...result(""), finishReason: "length" })
		const review = vi.fn(judge)
		const row = await runTrial(fixture, "raw", 1, "test", answer, review, read, signal)
		expect(row.error).toContain("Output limit")
		expect(row.checks).toEqual([])
		expect(review).not.toHaveBeenCalled()
		expect(summarize({ models: ["test"], trials: [row] } as Report)[0]).toMatchObject({ failures: 1, objective: 0, exact: 0 })
	})
	it("retains the original executable patch on empty repair", async () => {
		const first = JSON.stringify({ files: { "src/worker.js": "export class Worker {}" } })
		const answer = vi.fn().mockResolvedValueOnce(result(first)).mockResolvedValueOnce(result(""))
		const row = await runTrial(fixture, "raw", 1, "test", answer, judge, read, signal)
		expect(row.answer).toBe(first)
		expect(row.outputIssue).toContain("retained")
	})

	it("sends custom text without starter files, retries malformed judging and leaves executable scores empty", async () => {
		const f = { ...fixture, id: "custom", draft: "Write a haiku", requirements: ["Three lines"], tests: [], files: {} }
		const call = vi.fn(async () => result("three lines"))
		const evaluate = vi
			.fn()
			.mockResolvedValueOnce(result('{"passes":[true],"explanation":"wrong length"}'))
			.mockResolvedValueOnce(result('{"passes":[true,true],"explanation":"ok"}'))
			.mockResolvedValueOnce(result('{"passes":[false],"explanation":"missing"}'))
		const row = await runTrial(f, "raw", 1, "test", call, evaluate, read, signal)
		expect(call.mock.calls[0]).toEqual([expect.any(String), f.draft, "answer", undefined])
		expect(evaluate.mock.calls[1][3].json_schema.schema.properties.passes.minItems).toBe(2)
		expect(row.finalPrompt).toBe(f.draft)
		expect(summarize({ models: ["test"], trials: [row] } as Report)[0]).toMatchObject({
			objective: null,
			exact: null,
			judge: 0,
			fidelity: 1,
		})
	})

	it("executes starter code, rejects unsafe edits, and catches infinite loops", async () => {
		expect(FIXTURES).toHaveLength(FIXTURE_COUNT)
		for (const f of FIXTURES) {
			const checks = await objective(f, JSON.stringify({ files: f.files }))
			expect(checks[0].pass, f.id).toBe(true)
			expect(
				checks.slice(1).some((c) => !c.pass),
				f.id,
			).toBe(true)
			expect((await objective(f, '{"files":{"../escape.js":"evil"}}')).every((c) => !c.pass)).toBe(true)
			expect((await objective(f, "not JSON")).every((c) => !c.pass)).toBe(true)
		}
		expect(
			(
				await objective(fixture, JSON.stringify({ files: { "src/worker.js": "export class Worker{};while(true){}" } }))
			).every((c) => !c.pass),
		).toBe(true)
		expect(
			(await objective(fixture, JSON.stringify({ files: { "src/worker.js": "import fs from 'node:fs';" } }))).every(
				(c) => !c.pass,
			),
		).toBe(true)
	}, 15000)
	it("accepts an actual correct multi-file implementation", async () => {
		const f = FIXTURES.find((f) => f.id === "session-config")!
		const patch = {
			files: {
				"src/merge.js": `const plain=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
    export function merge(a,b){const out={};for(const src of [a,b])for(const k of Object.keys(src)){if(["__proto__","constructor","prototype"].includes(k))throw Error("unsafe");const v=src[k];if(v===undefined)continue;out[k]=plain(v)?merge(plain(out[k])?out[k]:{},v):Array.isArray(v)?v.map(x=>plain(x)?merge({},x):x):v;}return out;}`,
				"src/settings.js": `import {merge} from "./merge.js";import {defaults} from "./defaults.js";export class Settings{constructor(){this.profile={};this.task={}}setProfile(p){this.profile=merge({},p)}setTask(t){this.task=merge({},t)}clearTask(){this.task={}}get(){return merge(merge(defaults,this.profile),this.task)}}`,
			},
		}
		expect((await objective(f, JSON.stringify(patch))).filter((c) => !c.pass)).toEqual([])
	})
	it("validates the remaining three fixture answer keys against independent reference implementations", async () => {
		const references: Record<string, Record<string, string>> = {
			"delivery-journal": {
				"src/policy.js": `export function retryDelay(status,attempt){return [429,502,503,504].includes(status)&&attempt<=2?100*attempt:null}`,
				"src/journal.js": `export function empty(){return {waiting:[],active:null,done:[]}}export function clone(s){return JSON.parse(JSON.stringify(s))}`,
				"src/worker.js": `import {retryDelay} from "./policy.js";import {empty,clone} from "./journal.js";export class Worker{constructor(capacity,snapshot){this.capacity=capacity;this.s=snapshot?clone(snapshot):empty()}enqueue(id){if(this.s.waiting.length+Number(!!this.s.active)>=this.capacity||this.s.done.includes(id)||this.s.active?.id===id||this.s.waiting.some(j=>j.id===id))return false;this.s.waiting.push({id,attempt:0,due:0});return true}take(now){if(this.s.active)return null;const i=this.s.waiting.findIndex(j=>j.due<=now);if(i<0)return null;const j=this.s.waiting.splice(i,1)[0];j.attempt++;this.s.active=j;return j.id}finish(status,now){const j=this.s.active;if(!j)return null;this.s.active=null;const delay=retryDelay(status,j.attempt);if(delay!==null){j.due=now+delay;this.s.waiting.push(j);return {id:j.id,state:"retry"}}this.s.done.push(j.id);return {id:j.id,state:status<400?"ok":"failed"}}recover(){if(this.s.active){const j=this.s.active;this.s.active=null;j.attempt--;this.s.waiting.unshift(j)}}snapshot(){return clone(this.s)}}`,
			},
			"inventory-saga": {
				"src/basket.js": `export function normalize(lines){const m=new Map();for(const {sku,qty} of lines){if(!Number.isSafeInteger(qty)||qty<1)return null;m.set(sku,(m.get(sku)||0)+qty)}return Array.from(m,([sku,qty])=>({sku,qty})).sort((a,b)=>a.sku.localeCompare(b.sku))}`,
				"src/orders.js": `import {Stock} from "./stock.js";import {normalize} from "./basket.js";export class Orders{constructor(initial){this.stock=new Stock(initial);this.orders=new Map()}available(sku){return this.stock.available(sku)}reserve(id,lines){const basket=normalize(lines);if(!basket)return false;const prior=this.orders.get(id);if(prior)return JSON.stringify(prior.basket)===JSON.stringify(basket);if(basket.some(l=>!Object.prototype.hasOwnProperty.call(this.stock.counts,l.sku)||this.available(l.sku)<l.qty))return false;for(const l of basket)this.stock.debit(l.sku,l.qty);this.orders.set(id,{basket,state:"pending"});return true}cancel(id){const o=this.orders.get(id);if(o?.state!=="pending")return false;o.state="cancelled";for(const l of o.basket)this.stock.credit(l.sku,l.qty);return true}confirm(id){const o=this.orders.get(id);if(o?.state!=="pending")return false;o.state="confirmed";return true}}`,
			},
			"event-replay": {
				"src/state.js": `export function initial(){return {devices:{}}}export function copy(s){return JSON.parse(JSON.stringify(s))}`,
				"src/validate.js": `export function valid(e){return typeof e.id==="string"&&e.id.length>0&&Number.isInteger(e.seq)&&e.seq>0&&Number.isFinite(e.delta)}`,
				"src/projector.js": `import {initial,copy} from "./state.js";import {valid} from "./validate.js";export class Projector{constructor(snapshot){this.state=snapshot?copy(snapshot):initial();this.state.devices=Object.assign(Object.create(null),this.state.devices)}total(id){return this.state.devices[id]?.total??0}receive(e){if(!valid(e))return "invalid";const d=this.state.devices[e.id]??(this.state.devices[e.id]={seq:0,total:0,pending:{}});if(e.seq<=d.seq||Object.prototype.hasOwnProperty.call(d.pending,e.seq))return "duplicate";d.pending[e.seq]=e.delta;if(e.seq!==d.seq+1)return "buffered";while(Object.prototype.hasOwnProperty.call(d.pending,d.seq+1)){d.seq++;d.total+=d.pending[d.seq];delete d.pending[d.seq]}return "applied"}snapshot(){return copy(this.state)}}`,
			},
		}
		for (const [id, files] of Object.entries(references)) {
			const fixture = FIXTURES.find((f) => f.id === id)!
			expect(
				(await objective(fixture, JSON.stringify({ files }))).filter((c) => !c.pass),
				id,
			).toEqual([])
		}
	})
	it("records research failure but still solves the task with clarification", async () => {
		const row = await runTrial(
			fixture,
			"clarify+research",
			1,
			"test",
			async (system, data, phase) =>
				phase === "answer"
					? result(JSON.stringify({ files: fixture.files }))
					: result(
							system.includes("Decide whether public research")
								? JSON.stringify({ needed: true, reason: "External queue behavior" })
								: system.includes("generalize")
									? JSON.stringify({ projectQuery: "queue worker", solutionQuery: "queue retry" })
									: fixture.draft,
						),
			judge,
			async () => ({ items: [] }),
			signal,
		)
		expect(row.researchError).toContain("Source retrieval")
		expect(row.answer).toBeDefined()
		expect(row.error).toBeUndefined()
		expect(summarize({ models: ["test"], trials: [row] } as Report)[3]).toMatchObject({
			researchFailures: 1,
			objective: expect.any(Number),
			exact: 0,
			judge: 1,
			pairedDelta: null,
			researchExact: null,
		})
	})
	it("compares all four pipelines using the real preparation functions, fresh prompts, separate blind judgments and complete usage", async () => {
		const makeCall = (): ModelCall => async (system, data, phase) => {
			expect(JSON.stringify(data)).not.toContain("Snapshot mutation cannot corrupt either worker")
			if (phase === "answer") return result(JSON.stringify({ files: fixture.files }))
			if (system.includes("Decide whether public research"))
				return result(JSON.stringify({ needed: true, reason: "External queue behavior" }))
			if (system.includes("generalize"))
				return result(JSON.stringify({ projectQuery: "sqlite queue", solutionQuery: "sqlite contention" }))
			if (system.includes("Evaluate the sources"))
				return result(
					JSON.stringify({ findings: [{ id: 1, quote, technique: "FIFO work queue", limitation: "May block" }] }),
				)
			if (system.includes("Independently challenge"))
				return result(
					JSON.stringify({
						useful: true,
						compatible: true,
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
		expect(rows.map((r) => r.calls.filter((c) => c.phase === "prepare").length)).toEqual([0, 1, 1, 5])
		expect(rows.map((r) => r.calls.filter((c) => c.phase === "judge").length)).toEqual([2, 2, 2, 2])
		expect(rows.every((r) => r.checks[0].pass && r.checks.some((c) => !c.pass))).toBe(true)
		expect(rows[3].research).toContain("https://github.com/example/queue")
		expect(rows[3].queries?.projectQuery).toBe("sqlite queue")
		const report = { models: ["test"], trials: rows } as Report
		const summary = summarize(report)
		expect(summary[3].tokens.prepare).toEqual({ input: 50, output: 25, known: 5, calls: 5 })
		expect(summary[3]).toMatchObject({ pairedDelta: 0, ties: 1, exact: 0 })
	})
	it("skips unnecessary research without losing end-to-end scores", async () => {
		const publicRead = vi.fn(async (url: string) => read(url))
		const row = await runTrial(
			fixture,
			"clarify+research",
			1,
			"test",
			async (system, _, phase) =>
				phase === "answer"
					? result(JSON.stringify({ files: fixture.files }))
					: system.includes("Decide whether public research")
						? result('{"needed":false,"reason":"Self-contained"}')
						: result('{"rewrite":"","questions":[]}'),
			judge,
			publicRead,
			signal,
		)
		expect(publicRead).not.toHaveBeenCalled()
		expect(row.researchSkipped).toBe(true)
		expect(row.researchError).toBeUndefined()
		expect(summarize({ models: ["test"], trials: [row] } as Report)[3]).toMatchObject({
			researchSkipped: 1,
			researchFailures: 0,
			scored: 1,
			objective: expect.any(Number),
		})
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
			async () => result(JSON.stringify({ files: fixture.files })),
			async (...args) => {
				if (count++ < 2) return result("invalid")
				return judge(...args)
			},
			read,
			signal,
		)
		expect(row.judgeError).toContain("Invalid")
		expect(row.evaluation?.checks.every((c) => c.pass)).toBe(true)
		expect(row.checks[0].pass).toBe(true)
	})
	it("runs every fixture twice in reproducibly shuffled order with isolated calls and caches identical research URLs", async () => {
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
		const publicUrls: string[] = []
		let publicCalls = 0,
			modelCalls = 0
		await mockFetchForTesting(
			async (input, init) => {
				const url = String(input)
				if (url.startsWith("https://")) {
					publicCalls++
					publicUrls.push(url)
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
				} else if (system.includes("Decide whether public research"))
					text = JSON.stringify({ needed: true, reason: "External queue behavior" })
				else if (system.includes("generalize"))
					text = JSON.stringify({ projectQuery: "sqlite queue", solutionQuery: "sqlite contention" })
				else if (system.includes("Evaluate the sources"))
					text = JSON.stringify({ findings: [{ id: 1, quote, technique: "FIFO", limitation: "Latency" }] })
				else if (system.includes("Independently challenge"))
					text = JSON.stringify({
						useful: true,
						compatible: true,
						recommendation: "Use bounded queue",
						alternative: "Retry",
						risks: "Latency",
						verification: "Check capacity",
						sourceIds: [1],
					})
				else if (system.includes("Semantically reconstruct")) {
					const draft = JSON.parse(content).draft
					text = JSON.stringify({ rewrite: draft[0].toUpperCase() + draft.slice(1), questions: [] })
				} else if (system.includes("Audit the proposed")) {
					text = '{"faithful":true,"necessaryQuestions":true}'
				} else if (system.startsWith("Implement the task")) {
					text = JSON.stringify({ files: JSON.parse(content).files })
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
				const random = randomStream(report.seed)
				for (let i = 0; i < report.trials.length; i += 4)
					expect(report.trials.slice(i, i + 4).map((r: { arm: string }) => r.arm)).toEqual(shuffledArms(random))
				const full = JSON.parse((await clarifyBenchmark(controller, req("export"))).value)
				expect(full.trials[0].calls[0].request.system).toBeTruthy()
				expect(JSON.stringify(full)).not.toContain("Bearer test")
				expect(report.trials[0].calls[0].request).toBeUndefined()
				expect(
					report.summary.every(
						(r: { trials: number; failures: number }) => r.trials === FIXTURES.length * 2 && r.failures === 0,
					),
				).toBe(true)
				expect(publicCalls).toBe(4)
				expect(new Set(publicUrls).size).toBe(publicCalls)
				expect(publicUrls.filter((url) => url.includes("/search/advanced"))).toHaveLength(2)
				expect(publicUrls.filter((url) => url.includes("/search/repositories"))).toHaveLength(1)
				expect(publicUrls.filter((url) => url.endsWith("/readme"))).toHaveLength(1)
				expect(modelCalls).toBe(FIXTURES.length * 2 * 21)
				expect(report.settings.clarifyStrategy).toBe("semantic-rewrite-v1")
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

it("groups repeats, suppresses incomplete intervals and counts regressions", () => {
	const rows = FIXTURES.flatMap((f) =>
		[1, 2].flatMap((repeat) =>
			ARMS.map((arm) => ({
				fixture: f.id,
				model: "test",
				arm,
				repeat,
				original: f.draft,
				calls: [],
				checks: [{ name: "check", pass: arm === "raw" }],
			})),
		),
	)
	const report: Report = {
		schema: 3,
		created: "test",
		judge: "other",
		settings: { temperature: 0.2, outputLimit: 1024, research: "mock", scope: "test" },
		trials: rows,
		models: ["test"],
		total: rows.length,
		repeats: 2,
		status: "completed",
		seed: 16,
	}
	expect(summarize(report)[1]).toMatchObject({ pairs: 10, distinct: 5, interval: [-1, -1], regressionRate: 1, pairedDelta: -1 })
	expect(summarize({ ...report, status: "cancelled" })[1].interval).toBeNull()
	expect(taskInterval([1, 1, 1, 1], 5)).toBeNull()
	expect(summarize(report)[3].interval).toEqual([-1, -1])
})

it("replaces the draft and records but never answers follow-ups", async () => {
	const draft = "  Add a task scheduler. No retries. Keep the existing configuration format.  "
	const rewrite = "Add a task scheduler without retries or changes to the existing configuration format."
	const call: ModelCall = async (system, data, phase) =>
		phase === "prepare"
			? result(
					system.includes("Audit the proposed")
						? '{"faithful":true,"necessaryQuestions":true}'
						: JSON.stringify({ rewrite, questions: ["Which timezone?"] }),
				)
			: result(String(data))
	const row = await runTrial(
		{ ...fixture, draft, tests: [], files: {}, id: "custom" },
		"clarify",
		1,
		"test",
		call,
		async () => result("invalid"),
		read,
		signal,
	)
	expect(row.answer).toBe(rewrite)
	expect(row.finalPrompt).toBe(rewrite)
	expect(row.questions).toEqual(["Which timezone?"])
})

it("pairs raw and rewritten prompts against the same execution oracle and counts preparation overhead", async () => {
	const rewrite = "Repair the delivery module's duplicate and lost jobs on HTTP 429 and worker crashes. Make enqueue idempotent even after completion. Count queued and in-flight jobs toward capacity; never evict. Process due jobs FIFO without blocking on delayed retries. Retry only 429/502/503/504, at most twice after the initial attempt, with 100/200 ms backoff. Recover crashes by requeuing in-flight jobs without consuming an attempt. Persist all state including completed IDs via detached snapshots and restores. Preserve the public API and terminal result format; use explicit time, no timers or dependencies."
	const patch = JSON.stringify({ files: fixture.files })
	const calls: ModelCall = async (system, data, phase) => {
		if (phase === "prepare") {
			expect(data).toHaveProperty("project.files")
			return result(
				system.includes("Audit the proposed")
					? '{"faithful":true,"necessaryQuestions":true}'
					: JSON.stringify({ rewrite, questions: [] }),
			)
		}
		return result(patch)
	}
	const raw = await runTrial(fixture, "raw", 1, "test", calls, judge, read, signal)
	const rewritten = await runTrial(fixture, "clarify", 1, "test", calls, judge, read, signal)
	expect(raw.finalPrompt).toBe(fixture.draft)
	expect(rewritten.finalPrompt).toBe(rewrite)
	expect(rewritten.checks).toEqual(raw.checks)
	const summary = summarize({ models: ["test"], trials: [raw, rewritten] } as Report)
	expect(summary[2]).toMatchObject({
		pairs: 1,
		pairedDelta: 0,
		fidelity: 1,
		tokens: { prepare: { input: 20, output: 10, calls: 2 } },
	})
	expect(summary[0].tokens.prepare.calls).toBe(0)
})
