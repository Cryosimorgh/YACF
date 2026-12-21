// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { describe, expect, it, vi } from "vitest"
import { PromptPreparationRequest } from "@shared/proto/cline/models"
import { mockFetchForTesting } from "@/shared/net"
import { preparePrompt } from "@/core/controller/models/preparePrompt"
import type { Controller } from "@/core/controller"
import { research, planResearch, clarify, acceptanceCriteria } from "@/sdk/prompt-preparation"

const controller = {
	stateManager: { getGlobalSettingsKey: () => "plan" },
	getProviderConfigStore: () => ({
		read: () => ({ baseUrl: "http://localhost:9000/v1", apiKey: "private-key" }),
		readSelection: (_: unknown, mode: string) => ({ modelId: mode + "-model" }),
	}),
} as unknown as Controller
const terms = { projectQuery: "sqlite write queue", solutionQuery: "sqlite busy" }
const request = (action: string) =>
	PromptPreparationRequest.create({ action, requestId: "req", draft: "private-draft", ...terms })
const excerpt = "Serialize writes through one worker to avoid conflicting transactions."
const findings = { findings: [{ id: 1, quote: excerpt, technique: "Serialize writes", limitation: "Adds latency" }] }
const decision = {
	useful: true,
	compatible: true,
	sourceIds: [1],
	recommendation: "Queue writes",
	alternative: "Retry with jitter",
	risks: "Backpressure",
	verification: "Benchmark concurrent clients",
}
const read = async (url: string) => {
	if (url.includes("/search/repositories")) return { items: [{ full_name: "test/repo", archived: false, stargazers_count: 3 }] }
	if (url.endsWith("/readme")) return excerpt
	if (url.includes("search/advanced")) return { items: [{ title: "SQL locks", accepted_answer_id: 123 }] }
	return { items: [{ answer_id: 123, body: "<p>Enable the busy timeout and use a bounded retry for transient failures.</p>" }] }
}
describe("prompt preparation", () => {
	it("keeps the original and key off public endpoints and challenges actual source material", async () => {
		let calls = 0
		const seen: string[] = []
		await mockFetchForTesting(
			async (input, init) => {
				const url = String(input)
				if (url === "http://localhost:9000/v1/chat/completions") {
					const body = JSON.parse(String(init?.body))
					expect(body.model).toBe("plan-model")
					expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer private-key")
					const data = JSON.parse(body.messages[1].content)
					expect(data.draft).toBe("private-draft")
					if (calls === 1) {
						expect(data.sources).toHaveLength(2)
						expect(data.sources[0].body).toBe(excerpt)
					}
					if (calls === 2) {
						expect(data.findings).toEqual(findings.findings)
						expect(body.messages[0].content).toContain("challenge")
					}
					return Response.json({
						choices: [{ message: { content: JSON.stringify([terms, findings, decision][calls++]) } }],
					})
				}
				seen.push(url)
				expect(url).not.toContain("private-draft")
				expect(new Headers(init?.headers).has("Authorization")).toBe(false)
				expect(init?.redirect).toBe("error")
				const result = await read(url)
				return typeof result === "string" ? new Response(result) : Response.json(result)
			},
			async () => {
				expect(await preparePrompt(controller, request("plan"))).toMatchObject(terms)
				expect(seen).toHaveLength(0)
				const answer = await preparePrompt(controller, request("research"))
				expect(answer.text).toContain("https://github.com/test/repo#readme")
				expect(answer.text).toContain("Retry with jitter")
				expect(answer.text).toContain("Benchmark concurrent clients")
				expect(calls).toBe(3)
				expect(seen).toHaveLength(4)
			},
		)
	})
	it("refuses unsupported quotes and invented source numbers", async () => {
		await expect(
			research("task", terms, async () => JSON.stringify(findings).replace(excerpt, "Invented unsupported claim"), read),
		).rejects.toThrow("matching")
		const ask = vi
			.fn()
			.mockResolvedValueOnce(JSON.stringify(findings))
			.mockResolvedValue(JSON.stringify({ ...decision, sourceIds: [7] }))
		await expect(research("task", terms, ask, read)).rejects.toThrow("unsupported")
	})
	it("recovers invalid assessment and review using source excerpt IDs", async () => {
		const ask = vi
			.fn()
			.mockResolvedValueOnce("not JSON")
			.mockResolvedValueOnce(
				JSON.stringify({ findings: [{ id: 1, excerptId: 1, technique: "Serialize", limitation: "Latency" }] }),
			)
			.mockResolvedValueOnce(JSON.stringify({ ...decision, sourceIds: [99] }))
			.mockResolvedValueOnce(JSON.stringify(decision))
		const notes = await research("task", terms, ask, read)
		expect(notes).toContain(excerpt)
		expect(ask).toHaveBeenCalledTimes(4)
		expect(ask.mock.calls[1][1].correction).toMatch(/invalid/i)
		expect(ask.mock.calls[3][2].type).toBe("json_schema")
		expect(ask.mock.calls[3][1].correction).toContain("unsupported")
	})
	it("accepts structured lists and long reviews while retaining grounded citations", async () => {
		const ask = vi
			.fn()
			.mockResolvedValueOnce(JSON.stringify(findings))
			.mockResolvedValueOnce(
				JSON.stringify({ ...decision, sourceIds: ["1"], risks: ["loss", "latency"], verification: "test ".repeat(200) }),
			)
		expect(await research("task", terms, ask, read)).toContain("loss\nlatency")
	})
	it("reports empty searches without fabricating a conclusion", async () => {
		const ask = vi.fn()
		await expect(research("task", terms, ask, async () => ({ items: [] }))).rejects.toThrow("No readable")
		expect(ask).not.toHaveBeenCalled()
		await expect(
			planResearch("task", async () => JSON.stringify({ ...terms, projectQuery: "https://private/path" })),
		).rejects.toThrow("invalid")
	})
	it("can clarify without a search and removes model reasoning", async () => {
		await mockFetchForTesting(
			async (input, init) => {
				expect(String(input)).toBe("http://localhost:9000/v1/chat/completions")
				expect(String(init?.body)).toContain("negations")
				return Response.json({
					choices: [
						{ message: { content: '<think>private</think>{"highlights":[],"questions":["Which environment?"]}' } },
					],
				})
			},
			async () => expect((await preparePrompt(controller, request("clarify"))).questions).toEqual(["Which environment?"]),
		)
	})
	it("extracts only exact passages, never model-invented requirements", async () => {
		const draft = "Fix the delivery worker. No retries. Keep the original service interface."
		const plan = await clarify(draft, async () => JSON.stringify({ highlights: [2], questions: [] }))
		expect(plan.text).toBe("[Clarify · original excerpts]\n- No retries.")
		for (const output of [
			"Rewrite with retries",
			JSON.stringify({ highlights: [99], questions: [] }),
			JSON.stringify({ highlights: [], questions: [] }),
			JSON.stringify({ highlights: [1], questions: ["a?", "b?", "c?", "d?"] }),
		]) {
			expect((await clarify(draft, async () => output)).text).toBe("")
		}
	})
	it("withholds incompatible or unhelpful research", async () => {
		for (const flags of [{ useful: false }, { compatible: false }]) {
			const ask = vi
				.fn()
				.mockResolvedValueOnce(JSON.stringify(findings))
				.mockResolvedValueOnce(JSON.stringify({ ...decision, ...flags }))
			await expect(research("task", terms, ask, read)).rejects.toThrow("withheld")
		}
	})
	it("aborts an in-flight model request", async () => {
		await mockFetchForTesting(
			async (_, init) => new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(Error("abort")))),
			async () => {
				const running = preparePrompt(controller, request("plan"))
				await preparePrompt(controller, request("cancel"))
				await expect(running).rejects.toThrow("cancelled")
			},
		)
	})
})

describe("acceptance criteria generation", () => {
	it("assigns stable criterion IDs and uses requested level", async () => {
		const criteria = Array.from({length: 5}, (_, i) => ({ scenario: "Scenario " + i, expected: "Expected result " + i, verification: "Execute check " + i }))
		const ask = vi.fn().mockResolvedValue(JSON.stringify({ criteria }))
		const result = await acceptanceCriteria("Implement input validation", "thorough", ask)
		expect(result.text).toContain("AC-01: Scenario 0")
		expect(result.text).toContain("AC-05: Scenario 4")
		expect(ask.mock.calls[0][1]).toMatchObject({ level: "thorough", minimum: 5, maximum: 8 })
		expect(result.notice).toContain("not test results")
	})
	it("rejects malformed or insufficient criteria rather than inventing output", async () => {
		const ask = vi.fn().mockResolvedValue('{"criteria":[]}')
		await expect(acceptanceCriteria("Implement", "adversarial", ask)).rejects.toThrow("Acceptance criteria")
		expect(ask).toHaveBeenCalledTimes(2)
		await expect(acceptanceCriteria("Implement", "unknown", ask)).rejects.toThrow("Choose")
	})
})
