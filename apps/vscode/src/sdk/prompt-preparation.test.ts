// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.

import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { PromptPreparationRequest } from "@shared/proto/rimeforge/models"
import { describe, expect, it, vi } from "vitest"
import type { Controller } from "@/core/controller"
import { preparePrompt } from "@/core/controller/models/preparePrompt"
import { type AcceptanceProjectContext, collectAcceptanceProjectContext } from "@/sdk/acceptance-project-context"
import { acceptanceCriteria, clarify, planResearch, research } from "@/sdk/prompt-preparation"
import * as relayTransport from "@/sdk/relay-inference"
import { mockFetchForTesting } from "@/shared/net"

const controller = {
	stateManager: { getGlobalSettingsKey: () => "plan" },
	getClarifyConversationContext: () => [],
	getAcceptanceWorkspaceRoot: async () => undefined,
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
	it("routes search planning and other auxiliary actions through the selected relay transport", async () => {
		const baseUrl = "https://rimeforge-relay.invalid/" + encodeURIComponent("https://relay.example:8791") + "/v1"
		const apiKey = "rf-forward1." + "a".repeat(64) + "." + "b".repeat(16) + "." + "c".repeat(64)
		const relayedController = {
			...controller,
			getProviderConfigStore: () => ({
				read: () => ({ baseUrl, apiKey }),
				readSelection: () => ({ modelId: "relay-model" }),
			}),
		} as unknown as Controller
		const modelFetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
			const body = JSON.parse(String(init?.body))
			expect(body.stream).toBe(false)
			expect(body.model).toBe("relay-model")
			return Response.json({ choices: [{ message: { content: JSON.stringify(terms) } }] })
		})
		const select = vi.spyOn(relayTransport, "createProfileInferenceFetch").mockReturnValue(modelFetch as unknown as typeof fetch)
		try {
			await mockFetchForTesting(async () => { throw Error("Unexpected direct/public fetch") }, async () => {
				expect(await preparePrompt(relayedController, request("plan"))).toMatchObject(terms)
				expect(select).toHaveBeenCalledWith(baseUrl, apiKey, expect.any(Function))
				expect(modelFetch).toHaveBeenCalledWith(baseUrl + "/chat/completions", expect.anything())
				modelFetch.mockResolvedValueOnce(Response.json({ choices: [{ message: { content: "Saved digest" } }] }))
				expect((await preparePrompt(relayedController, request("digestChunk"))).text).toBe("Saved digest")
			})
			modelFetch.mockResolvedValueOnce(new Response("private upstream details", { status: 403 }))
			await expect(preparePrompt(relayedController, request("plan"))).rejects.toThrow(/Relay model request HTTP 403/)
			expect(modelFetch).toHaveBeenCalledTimes(3)
		} finally {
			select.mockRestore()
		}
	})
	it("does not retry transport failures or expose raw connection details", async () => {
		const bad = vi.fn(async () => { throw new TypeError("secret endpoint", { cause: { code: "ECONNREFUSED" } }) })
		await mockFetchForTesting(bad, async () => {
			await expect(preparePrompt(controller, request("plan"))).rejects.toThrow("Model connection refused")
		})
		expect(bad).toHaveBeenCalledTimes(1)
	})
	it("describes incomplete and malformed model responses without repeating requests", async () => {
		const bad = vi.fn(async () => new Response("not JSON", { status: 200 }))
		await mockFetchForTesting(bad, async () => {
			await expect(preparePrompt(controller, request("plan"))).rejects.toThrow("invalid JSON")
		})
		expect(bad).toHaveBeenCalledTimes(1)
	})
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
				expect(String(init?.body)).toContain("negation")
				return Response.json({
					choices: [
						{
							message: {
								content: String(init?.body).includes("clarification_fidelity")
									? '{"faithful":true,"necessaryQuestions":true}'
									: '<think>private</think>{"rewrite":"","questions":["Which environment?"]}',
							},
						},
					],
				})
			},
			async () => expect((await preparePrompt(controller, request("clarify"))).questions).toEqual(["Which environment?"]),
		)
	})
	it("returns a complete semantic replacement and checks fidelity", async () => {
		const draft = "Fix the delivery worker. No retries. Keep the original service interface."
		const rewrite = "Repair the delivery worker without retrying failed deliveries or changing its public interface."
		const ask = vi
			.fn()
			.mockResolvedValueOnce(JSON.stringify({ rewrite, questions: [] }))
			.mockResolvedValueOnce('{"faithful":true,"necessaryQuestions":true}')
		expect((await clarify(draft, ask)).text).toBe(rewrite)
		expect(ask.mock.calls[1][1]).toMatchObject({ draft, rewrite })
	})
	it("retains original on unchanged, legacy, inflated, or unfaithful output", async () => {
		const draft = "Fix the worker. No retries."
		for (const output of [
			"Rewrite with retries",
			JSON.stringify({ highlights: [2], questions: [] }),
			JSON.stringify({ rewrite: draft, questions: [] }),
			JSON.stringify({ rewrite: draft + "\n- No retries.", questions: [] }),
			JSON.stringify({ rewrite: "Enable retries.", questions: [] }),
		]) {
			const ask = vi
				.fn()
				.mockResolvedValueOnce(output)
				.mockResolvedValueOnce('{"faithful":false,"necessaryQuestions":false}')
			expect((await clarify(draft, ask)).text).toBe("")
		}
	})
	it("does not audit a no-op and suppresses questions rejected by the fidelity review", async () => {
		const clear = vi.fn().mockResolvedValue('{"rewrite":"","questions":[]}')
		expect((await clarify("List three colors.", clear)).text).toBe("")
		expect(clear).toHaveBeenCalledTimes(1)
		const ask = vi.fn()
			.mockResolvedValueOnce('{"rewrite":"","questions":["Which colors?"]}')
			.mockResolvedValueOnce('{"faithful":true,"necessaryQuestions":false}')
		expect((await clarify("List three colors.", ask)).questions).toEqual([])
	})

	it("uses context and answers without returning redundant questions", async () => {
		const context = {
			conversation: [{ role: "user" as const, text: "The worker is delivery.ts." }],
			answers: [{ question: "Platform?", answer: "Linux" }],
		}
		const rewrite = "Fix delivery.ts on Linux."
		const ask = vi
			.fn()
			.mockResolvedValueOnce(JSON.stringify({ rewrite, questions: ["Platform?"] }))
			.mockResolvedValueOnce('{"faithful":true,"necessaryQuestions":false}')
		expect(await clarify("Fix that worker.", ask, context)).toMatchObject({ text: rewrite, questions: [] })
		expect(ask.mock.calls[0][1]).toMatchObject(context)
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
		const criteria = Array.from({ length: 5 }, (_, i) => ({
			criterion: "Scenario " + i + " → expected result",
		}))
		const ask = vi.fn().mockResolvedValue(JSON.stringify({ criteria }))
		const result = await acceptanceCriteria("Implement input validation", "thorough", ask)
		expect(result.text).toContain("AC-01: Scenario 0")
		expect(result.text).toContain("AC-05: Scenario 4")
		expect(ask.mock.calls[0][1]).toMatchObject({ level: "thorough", maximum: 8 })
		expect(result.text.split("\n")).toHaveLength(5)
		expect(result.notice).toContain("not test results")
	})
	it("uses one criterion for a simple request even at the adversarial level", async () => {
		const ask = vi.fn().mockResolvedValue(JSON.stringify({ criteria: [{ criterion: "Empty input → validation error" }] }))
		const result = await acceptanceCriteria("Reject empty input", "adversarial", ask)
		expect(result.text).toBe("AC-01: Empty input → validation error")
		expect(ask).toHaveBeenCalledTimes(1)
	})
	it("rejects essays and multiline criteria and requests a shorter response", async () => {
		const ask = vi.fn()
			.mockResolvedValueOnce(JSON.stringify({ criteria: [{ criterion: "word ".repeat(40) }] }))
			.mockResolvedValueOnce(JSON.stringify({ criteria: [{ criterion: "Empty input → validation error" }] }))
		expect((await acceptanceCriteria("Reject empty input", "basic", ask)).text).toBe("AC-01: Empty input → validation error")
		expect(ask.mock.calls[1][0]).toContain("shorter JSON")
		const multiline = vi.fn().mockResolvedValue(JSON.stringify({ criteria: [{ criterion: "First line\nSecond line" }] }))
		await expect(acceptanceCriteria("Reject empty input", "basic", multiline)).rejects.toThrow("Acceptance criteria")
	})
	it("does not silently truncate requirements that cannot fit", async () => {
		const ask = vi.fn()
		await expect(acceptanceCriteria("requirement ".repeat(1000), "basic", ask, undefined, 2048)).rejects.toThrow("available context")
		expect(ask).not.toHaveBeenCalled()
	})

	it("rejects malformed or insufficient criteria rather than inventing output", async () => {
		const ask = vi.fn().mockResolvedValue('{"criteria":[]}')
		await expect(acceptanceCriteria("Implement", "adversarial", ask)).rejects.toThrow("Acceptance criteria")
		expect(ask).toHaveBeenCalledTimes(2)
		await expect(acceptanceCriteria("Implement", "unknown", ask)).rejects.toThrow("Choose")
	})
})

describe("project-aware acceptance criteria", () => {
	it("reads current project evidence, relevant tests, commands and guidance without sending ignored files or credentials", () => {
		const root = fs.mkdtempSync(path.join(os.tmpdir(), "rimeforge-ac-project-"))
		try {
			execFileSync("git", ["init", root], { stdio: "ignore" })
			fs.mkdirSync(path.join(root, "src"))
			fs.mkdirSync(path.join(root, "tests"))
			fs.writeFileSync(path.join(root, "AGENTS.md"), "Run tests before acceptance.")
			fs.writeFileSync(
				path.join(root, "package.json"),
				JSON.stringify({ packageManager: "bun@1", scripts: { "test:auth": "vitest tests/auth.test.ts" } }),
			)
			fs.writeFileSync(
				path.join(root, "src", "auth.ts"),
				"export function login() { return true };\nconst password = 'DO_NOT_INCLUDE_SECRET'",
			)
			fs.writeFileSync(path.join(root, "tests", "auth.test.ts"), "test('login',()=>assert(true))")
			fs.writeFileSync(path.join(root, ".gitignore"), "ignored.ts\n")
			fs.writeFileSync(path.join(root, "ignored.ts"), "login forbidden")
			fs.writeFileSync(path.join(root, ".env"), "SECRET=bad")
			const context = collectAcceptanceProjectContext(root, "Fix auth login")
			expect(context.inventory).toBe("git")
			expect(context.files.map((file) => file.path)).toEqual(
				expect.arrayContaining(["AGENTS.md", "package.json", "src/auth.ts", "tests/auth.test.ts"]),
			)
			expect(context.testCommands).toContainEqual(expect.objectContaining({ command: "bun run test:auth", cwd: "." }))
			expect(JSON.stringify(context)).not.toContain("DO_NOT_INCLUDE_SECRET")
			expect(context.files.some((file) => [".env", "ignored.ts"].includes(file.path))).toBe(false)
		} finally {
			fs.rmSync(root, { recursive: true, force: true })
		}
	})
	const project: AcceptanceProjectContext = {
		project: "test",
		inventory: "git",
		files: [
			{
				id: "P01",
				path: "package.json",
				kind: "config",
				lines: "package metadata",
				excerpt: '{"scripts":{"test":"vitest"}}',
			},
			{ id: "P02", path: "tests/login.test.ts", kind: "test", lines: "1-10", excerpt: "existing login test" },
		],
		testCommands: [{ source: "P01", command: "bun run test", cwd: "." }],
	}
	const items = Array.from({ length: 3 }, (_, i) => ({
		criterion: "Scenario " + i + " → expected frontend state",
		sources: ["P01", "P02"],
		check: "C01",
	}))
	it("passes actual evidence to the model, renders cited paths and selects only real project commands", async () => {
		const ask = vi.fn().mockResolvedValue(JSON.stringify({ criteria: items }))
		const result = await acceptanceCriteria("Fix login", "basic", ask, project)
		expect(ask.mock.calls[0][1]).toMatchObject({
			project: { files: project.files, testCommands: [{ id: "C01", command: "bun run test", source: "P01" }] },
		})
		expect(result.text).toContain("tests/login.test.ts (1-10)")
		expect(result.text).toContain("C01=bun run test (cwd: .)")
		expect(result.notice).toContain("Grounded in 2 local project files")
	})
	it("shrinks project evidence on a context error without truncating the draft", async () => {
		const large = { ...project, files: [...project.files, ...Array.from({ length: 10 }, (_, i) => ({
			id: "P" + String(i + 3).padStart(2, "0"), path: "src/file" + i + ".ts", kind: "source" as const,
			lines: "1-24", excerpt: "implementation details ".repeat(100),
		}))] }
		const ask = vi.fn().mockRejectedValueOnce(new Error("context length exceeded"))
			.mockResolvedValueOnce(JSON.stringify({ criteria: items }))
		const draft = "Fix login and keep existing sessions"
		const result = await acceptanceCriteria(draft, "basic", ask, large, 4096)
		expect(ask.mock.calls[0][1].draft).toBe(draft)
		expect(ask.mock.calls[1][1].draft).toBe(draft)
		expect(JSON.stringify(ask.mock.calls[1][1]).length).toBeLessThan(JSON.stringify(ask.mock.calls[0][1]).length)
		expect(result.text.split("\n").filter(line => line.startsWith("AC-"))).toHaveLength(3)
		expect(result.text.match(/bun run test/g)).toHaveLength(1)
	})

	it("rejects invented evidence or commands instead of silently generating ungrounded AC", async () => {
		const ask = vi
			.fn()
			.mockResolvedValue(JSON.stringify({ criteria: items.map((item) => ({ ...item, sources: ["P99"], check: "C99" })) }))
		await expect(acceptanceCriteria("Fix login", "basic", ask, project)).rejects.toThrow("actual project evidence")
		expect(ask).toHaveBeenCalledTimes(2)
	})
	it("rejects an unknown command even when the cited project file exists", async () => {
		const ask = vi.fn().mockResolvedValue(JSON.stringify({ criteria: items.map((item) => ({ ...item, check: "C99" })) }))
		await expect(acceptanceCriteria("Fix login", "basic", ask, project)).rejects.toThrow("supplied project check ID")
	})
	it("sends the project evidence through the actual preparation RPC", async () => {
		const root = fs.mkdtempSync(path.join(os.tmpdir(), "rimeforge-ac-rpc-"))
		try {
			fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ scripts: { test: "vitest" } }))
			const scoped = { ...controller, getAcceptanceWorkspaceRoot: async () => root } as unknown as Controller
			await mockFetchForTesting(
				async (_input, init) => {
					const body = JSON.parse(String(init?.body))
					const data = JSON.parse(body.messages[1].content)
					expect(body.max_tokens).toBe(900)
					expect(data.project.files).toContainEqual(expect.objectContaining({ path: "package.json" }))
					expect(data.project.testCommands).toContainEqual(expect.objectContaining({ command: "npm run test" }))
					return Response.json({
						choices: [
							{
								message: {
									content: JSON.stringify({ criteria: items.map((item) => ({ ...item, sources: ["P01"] })) }),
								},
							},
						],
					})
				},
				async () => {
					const response = await preparePrompt(
						scoped,
						PromptPreparationRequest.create({
							action: "acceptance",
							requestId: "project-aware",
							draft: "Fix login",
							acceptanceLevel: "basic",
						}),
					)
					expect(response.text).toContain("package.json")
					expect(response.notice).toContain("Grounded in 1 local project files")
				},
			)
		} finally {
			fs.rmSync(root, { recursive: true, force: true })
		}
	})
})
