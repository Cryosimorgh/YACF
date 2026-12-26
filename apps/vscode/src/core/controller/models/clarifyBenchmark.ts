// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { createHash, randomBytes } from "node:crypto"
import { family, randomStream, shuffledArms } from "@shared/ClarifyBenchmark"
import { String as ProtoString } from "@shared/proto/rimeforge/common"
import type { ClarifyBenchmarkRequest } from "@shared/proto/rimeforge/models"
import { ARMS, FIXTURES, type ModelCall, type Report, runTrial, summarize } from "@/sdk/clarify-benchmark"
import { queries } from "@/sdk/prompt-preparation"
import { validateDiscoveryEndpoint, type YacfStoredProfile } from "@/sdk/yacf-profile-policy"
import { fetch } from "@/shared/net"
import type { Controller } from ".."
import { bounded } from "./preparePrompt"

type Job = { abort: AbortController; report: Report }
const jobs = new WeakMap<Controller, Job>()
const usageValue = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null)

function caller(profile: YacfStoredProfile, signal: AbortSignal, outputLimit: number): ModelCall {
	const endpoint = validateDiscoveryEndpoint(profile.baseUrl) + "/chat/completions"
	return async (system, data, _phase, format) => {
		const start = Date.now()
		const limit = AbortSignal.any([signal, AbortSignal.timeout(180000)])
		try {
			const send = (response_format?: unknown) =>
				fetch(endpoint, {
					method: "POST",
					redirect: "error",
					signal: limit,
					headers: {
						"Content-Type": "application/json",
						...(profile.apiKey ? { Authorization: "Bearer " + profile.apiKey } : {}),
					},
					body: JSON.stringify({
						model: profile.modelId,
						temperature: 0.2,
						stream: false,
						response_format,
						max_tokens: outputLimit,
						messages: [
							{ role: "system", content: system },
							{ role: "user", content: typeof data === "string" ? data : JSON.stringify(data) },
						],
					}),
				})
			let response = await send(format)
			if (format && [400, 422].includes(response.status)) {
				await response.body?.cancel()
				response = await send()
			}
			if (!response.ok) throw Error("Model HTTP " + response.status)
			const parsed = JSON.parse(await bounded(response, 2_000_000))
			const choice = parsed.choices?.[0]
			if (typeof choice?.message?.content !== "string") throw Error("Model returned no text")
			// Keep truncated responses for objective failure/usage accounting.
			const text = choice.message.content.replace(/<think>[\s\S]*?<\/think>/gi, "").trim()
			return {
				text,
				ms: Date.now() - start,
				finishReason: typeof choice.finish_reason === "string" ? choice.finish_reason : undefined,
				usage: { input: usageValue(parsed.usage?.prompt_tokens), output: usageValue(parsed.usage?.completion_tokens) },
			}
		} catch (e) {
			if (limit.aborted) throw Error("Cancelled or model timeout")
			if (e instanceof Error && /^Model (HTTP|returned)/.test(e.message)) throw e
			throw Error("Model transport or response error")
		}
	}
}

export async function clarifyBenchmark(controller: Controller, request: ClarifyBenchmarkRequest): Promise<ProtoString> {
	const previous = jobs.get(controller)
	const snapshot = (full = false) =>
		ProtoString.create({
			value: JSON.stringify(
				previous
					? {
							...previous.report,
							trials: full
								? previous.report.trials
								: previous.report.trials.map((t) => ({
										...t,
										calls: t.calls.map(({ request, response, ...rest }) => rest),
									})),
							summary: summarize(previous.report),
						}
					: null,
			),
		})
	if (request.action === "export") return snapshot(true)
	if (request.action === "status") return snapshot()
	if (request.action === "cancel") {
		previous?.abort.abort()
		return snapshot()
	}
	if (request.action !== "start") throw Error("Unknown benchmark action")
	if (previous?.report.status === "running") throw Error("Benchmark already running")
	if (!Number.isInteger(request.repeats) || request.repeats < 2 || request.repeats > 5) throw Error("Choose 2–5 repeats")
	const custom = request.customPrompt !== ""
	const criteria = request.criteria.map((t) => t.trim()).filter(Boolean)
	if (
		custom &&
		(!request.customPrompt.trim() ||
			request.customPrompt.length > 24000 ||
			criteria.length < 1 ||
			criteria.length > 20 ||
			criteria.some((t) => t.length > 1000))
	)
		throw Error("Provide a prompt and 1–20 criteria of up to 1000 characters each.")
	const publicTerms = custom
		? queries.parse({ projectQuery: request.projectQuery, solutionQuery: request.solutionQuery })
		: undefined
	const suite = custom
		? [{ id: "custom", category: "Custom", draft: request.customPrompt, requirements: criteria, files: {}, tests: [] }]
		: FIXTURES
	const ids = [...new Set(request.profileIds)]
	if (ids.length < 1 || ids.length > 3) throw Error("Select 1–3 tested profiles")
	const data = JSON.parse(controller.stateManager.getYacfProfileData() ?? '{"profiles":[]}')
	const find = (id: string): YacfStoredProfile => {
		const p = data.profiles.find((x: YacfStoredProfile) => x.id === id)
		if (!p?.modelId || !p.baseUrl) throw Error("Save an API profile first")
		validateDiscoveryEndpoint(p.baseUrl)
		if (!Number.isInteger(p.maxTokens) || p.maxTokens < 1) throw Error("Profile has an invalid output token limit")
		return p
	}
	const profiles = ids.map(find)
	const judge = find(request.judgeProfileId)
	const outputLimit = Math.min(8192, judge.maxTokens, ...profiles.map((p) => p.maxTokens))
	if (profiles.some((p) => p.modelId.trim().toLowerCase() === judge.modelId.trim().toLowerCase()))
		throw Error("Choose a separate judge model with a different model ID")
	const label = (p: YacfStoredProfile) => p.name + " (" + p.modelId + ") [" + p.id.slice(0, 8) + "]"
	const abort = new AbortController()
	const report: Report = {
		schema: 3,
		seed: randomBytes(4).readUInt32LE(),
		suiteHash: createHash("sha256").update(JSON.stringify(suite)).digest("hex"),
		judgeWarning:
			!family(judge.modelId) || profiles.some((p) => !family(p.modelId) || family(p.modelId) === family(judge.modelId))
				? "Judge family overlaps or is unknown. Treat judge scores as advisory."
				: undefined,
		created: new Date().toISOString(),
		status: "running",
		repeats: request.repeats,
		total: profiles.length * request.repeats * suite.length * ARMS.length,
		judge: label(judge),
		models: profiles.map(label),
		trials: [],
		settings: {
			temperature: 0.2,
			clarifyStrategy: "semantic-rewrite-v1",
			outputLimit,
			research: "Live GitHub/Stack Overflow; public keywords only; successful identical URL responses cached per run.",
			scope: custom
				? "Custom prompt with independent criteria. No executable tests."
				: "Starter repositories; changed files executed in isolated QuickJS with hidden behavioral tests and one public smoke repair. Research fallback recorded separately. Independent judge assesses rewrite and answer separately. Arm order is shuffled with the exported seed. No hidden answer key sent.",
		},
	}
	const job = { abort, report }
	jobs.set(controller, job)
	const cache = new Map<string, Promise<unknown>>()
	const read = async (url: string, accept = "application/json") => {
		const target = new URL(url)
		if (target.protocol !== "https:" || !["api.github.com", "api.stackexchange.com"].includes(target.host))
			throw Error("Invalid research host")
		const key = accept + " " + url
		if (!cache.has(key)) {
			const result = (async () => {
				const response = await fetch(target, {
					redirect: "error",
					signal: AbortSignal.any([abort.signal, AbortSignal.timeout(12000)]),
					headers: { Accept: accept, "User-Agent": "RimeForge-Benchmark" },
				})
				const body = await bounded(response, 1_000_000)
				return accept === "application/json" ? JSON.parse(body) : body
			})()
			cache.set(key, result)
			void result.catch(() => cache.delete(key))
		}
		return cache.get(key)!
	}
	void (async () => {
		try {
			const random = randomStream(report.seed!)
			const evaluate = caller(judge, abort.signal, outputLimit)
			for (const profile of profiles) {
				const call = caller(profile, abort.signal, outputLimit)
				for (let repeat = 0; repeat < request.repeats; repeat++) {
					for (let i = 0; i < suite.length; i++) {
						for (const arm of shuffledArms(random)) {
							abort.signal.throwIfAborted()
							const started = Date.now()
							const row = await runTrial(
								suite[i],
								arm,
								repeat + 1,
								label(profile),
								call,
								evaluate,
								read,
								abort.signal,
								publicTerms,
							)
							if (abort.signal.aborted) break
							row.elapsedMs = Date.now() - started
							report.trials.push(row)
						}
					}
				}
			}
		} finally {
			report.status = abort.signal.aborted ? "cancelled" : "completed"
		}
	})().catch(() => {
		report.status = "cancelled"
	})
	return ProtoString.create({ value: JSON.stringify({ ...report, summary: summarize(report) }) })
}
