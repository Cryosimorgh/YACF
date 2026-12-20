// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { describe, it, expect, vi } from "vitest"
import ClarifyInspector from "./ClarifyInspector"
import { FIXTURE_COUNT } from "@shared/ClarifyBenchmark"
const mocks = vi.hoisted(() => ({ profiles: vi.fn(), rpc: vi.fn() }))
vi.mock("@/services/grpc-client", () => ({
	ModelsServiceClient: { manageYacfProfiles: mocks.profiles, clarifyBenchmark: mocks.rpc },
}))
describe("Clarify inspector", () => {
	it("requires an independent judge, launches repeated trials, presents measured progress and cancels", async () => {
		mocks.profiles.mockResolvedValue({
			activeId: "a",
			profiles: [
				{ id: "a", name: "Qwen", modelId: "qwen" },
				{ id: "b", name: "Alias", modelId: "qwen" },
				{ id: "j", name: "Judge", modelId: "judge" },
			],
		})
		const report = {
			status: "running",
			total: FIXTURE_COUNT * 8,
			trials: [],
			summary: [],
			judge: "Judge",
			repeats: 2,
			settings: { temperature: 0.2, outputLimit: 4096 },
		}
		mocks.rpc.mockImplementation(async (req) => ({
			value: JSON.stringify(
				req.action === "start" ? report : req.action === "cancel" ? { ...report, status: "cancelled" } : null,
			),
		}))
		render(<ClarifyInspector defaultOpen />)
		await screen.findByText("Qwen · qwen")
		expect(screen.queryByRole("option", { name: "Alias · qwen" })).toBeNull()
		expect((screen.getByText("Run benchmark") as HTMLButtonElement).disabled).toBe(true)
		fireEvent.change(screen.getByLabelText("Independent judge"), { target: { value: "j" } })
		fireEvent.click(screen.getByText("Run benchmark"))
		await screen.findByText("Cancel benchmark")
		expect(mocks.rpc.mock.calls.find((c) => c[0].action === "start")?.[0]).toMatchObject({
			profileIds: ["a"],
			judgeProfileId: "j",
			repeats: 2,
		})
		expect(screen.getByRole("progressbar").getAttribute("max")).toBe(String(FIXTURE_COUNT * 8))
		fireEvent.click(screen.getByText("Cancel benchmark"))
		await waitFor(() => expect(screen.getByRole("status").textContent).toContain("cancelled"))
	})
	it("submits only the custom prompt, rubric and public terms for the custom run", async () => {
		mocks.rpc.mockResolvedValue({ value: "null" })
		mocks.profiles.mockResolvedValue({
			activeId: "a",
			profiles: [
				{ id: "a", modelId: "a", name: "A" },
				{ id: "j", modelId: "j", name: "J" },
			],
		})
		render(<ClarifyInspector defaultOpen />)
		await screen.findByText("A · a")
		for (const [label, value] of [
			["Benchmark task", "custom"],
			["Benchmark prompt", "Write a haiku"],
			["Judging criteria (one per line)", "Three lines\nWinter"],
			["GitHub keywords", "haiku project"],
			["Stack Overflow keywords", "poetry format"],
			["Independent judge", "j"],
		])
			fireEvent.change(screen.getByLabelText(label), { target: { value } })
		fireEvent.click(screen.getByText("Run benchmark"))
		await waitFor(() =>
			expect(mocks.rpc).toHaveBeenCalledWith(
				expect.objectContaining({
					action: "start",
					customPrompt: "Write a haiku",
					criteria: ["Three lines", "Winter"],
					projectQuery: "haiku project",
					solutionQuery: "poetry format",
				}),
			),
		)
	})
})
