// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { fireEvent, render, screen, act } from "@testing-library/react"
import { useState } from "react"
import { beforeEach, describe, it, expect, vi } from "vitest"
import PromptPreparation from "./PromptPreparation"
const rpc = vi.hoisted(() => vi.fn())
vi.mock("@/services/grpc-client", () => ({ ModelsServiceClient: { preparePrompt: rpc } }))
function Editor() {
	const [draft, change] = useState("Original")
	return (
		<>
			<textarea aria-label="Draft" value={draft} onChange={(e) => change(e.target.value)} />
			<PromptPreparation draft={draft} onChange={change} />
		</>
	)
}
const draft = () => (screen.getByLabelText("Draft") as HTMLTextAreaElement).value
describe("prompt controls", () => {
	beforeEach(() => rpc.mockReset())
	it("reviews public keywords, combines both actions and lets the user undo", async () => {
		rpc.mockResolvedValueOnce({ projectQuery: "project", solutionQuery: "fix" })
			.mockResolvedValueOnce({ text: "Findings" })
			.mockResolvedValueOnce({ text: "Clear" })
		render(<Editor />)
		fireEvent.click(screen.getByRole("button", { name: "Research" }))
		fireEvent.change(await screen.findByLabelText("GitHub projects"), { target: { value: "changed" } })
		expect(rpc).toHaveBeenCalledTimes(1)
		fireEvent.click(screen.getByText("Search and evaluate"))
		fireEvent.click(await screen.findByText("Add findings to prompt"))
		expect(rpc.mock.calls[1][0].projectQuery).toBe("changed")
		expect(draft()).toBe("Original\n\nFindings")
		fireEvent.click(screen.getByRole("button", { name: "Clarify" }))
		fireEvent.change(await screen.findByLabelText("Rewritten prompt"), { target: { value: "Edited" } })
		expect(draft()).toBe("Original\n\nFindings")
		fireEvent.click(screen.getByText("Apply rewrite"))
		expect(draft()).toBe("Edited\n\nFindings")
		fireEvent.click(screen.getByText("Undo"))
		fireEvent.click(screen.getByText("Undo"))
		expect(draft()).toBe("Original")
	})
	it("does not rewrite or duplicate an existing acceptance contract", async () => {
		rpc.mockResolvedValueOnce({ text: "AC-01: Existing criterion" }).mockResolvedValueOnce({ text: "Rewritten task." })
		render(<Editor />)
		fireEvent.click(screen.getByRole("button", { name: "Acceptance criteria" }))
		fireEvent.click(screen.getByRole("button", { name: "Generate criteria" }))
		fireEvent.click(await screen.findByText("Apply acceptance criteria"))
		const original = draft()
		fireEvent.click(screen.getByRole("button", { name: "Clarify" }))
		fireEvent.click(await screen.findByText("Apply rewrite"))
		expect(rpc.mock.calls[1][0].draft).toBe("Original")
		expect(draft()).toBe("Rewritten task." + original.slice("Original".length))
		fireEvent.click(screen.getByText("Undo"))
		expect(draft()).toBe(original)
	})

	it("discards stale completions if the user edits the draft", async () => {
		let finish!: (value: unknown) => void
		rpc.mockReturnValueOnce(
			new Promise((resolve) => {
				finish = resolve
			}),
		).mockResolvedValue({})
		render(<Editor />)
		fireEvent.click(screen.getByRole("button", { name: "Clarify" }))
		fireEvent.change(screen.getByLabelText("Draft"), { target: { value: "Change" } })
		await act(async () => finish({ text: "Old" }))
		expect(rpc.mock.calls[1][0].action).toBe("cancel")
		expect(screen.queryByText("Apply rewrite")).toBeNull()
		expect(draft()).toBe("Change")
	})
	it("integrates answered questions into a second rewrite after explicit approval and supports undo", async () => {
		rpc.mockResolvedValueOnce({ text: "", questions: ["Which platform?", "Which timezone?"] }).mockResolvedValueOnce({
			text: "Implement for Linux.",
		})
		render(<Editor />)
		fireEvent.click(screen.getByRole("button", { name: "Clarify" }))
		fireEvent.change(await screen.findByLabelText("Which platform?"), { target: { value: "Linux" } })
		expect(draft()).toBe("Original")
		fireEvent.click(screen.getByText("Rewrite with answers"))
		expect(rpc.mock.calls[1][0]).toMatchObject({
			draft: "Original",
			clarificationAnswers: [{ question: "Which platform?", answer: "Linux" }],
		})
		fireEvent.click(await screen.findByText("Apply rewrite"))
		expect(draft()).toBe("Implement for Linux.")
		fireEvent.click(screen.getByText("Undo"))
		expect(draft()).toBe("Original")
	})
	it("skips optional questions without touching the draft", async () => {
		rpc.mockResolvedValue({ text: "", questions: ["Which platform?"] })
		render(<Editor />)
		fireEvent.click(screen.getByRole("button", { name: "Clarify" }))
		fireEvent.click(await screen.findByText("Skip questions"))
		expect(screen.queryByText("Optional questions")).toBeNull()
		expect(draft()).toBe("Original")
	})
})

describe("acceptance criteria control", () => {
	beforeEach(() => rpc.mockReset())
	it("selects verification depth and appends criteria only after review", async () => {
		rpc.mockResolvedValue({text: "AC-01: normal input\n  Expected: valid result\n  Verify: run test"})
		render(<Editor />)
		fireEvent.click(screen.getByRole("button", {name: "Acceptance criteria"}))
		fireEvent.click(screen.getByRole("radio", {name: /Adversarial/}))
		fireEvent.click(screen.getByRole("button", {name: "Generate criteria"}))
		await screen.findByLabelText("Acceptance criteria to apply")
		expect(rpc.mock.calls[0][0]).toMatchObject({action: "acceptance", acceptanceLevel: "adversarial"})
		expect(draft()).toBe("Original")
		fireEvent.click(screen.getByText("Apply acceptance criteria"))
		expect(draft()).toContain("[RimeForge AC v1: adversarial]")
		expect(draft()).toContain("AC-01: normal input")
		fireEvent.click(screen.getByText("Undo"))
		expect(draft()).toBe("Original")
	})
})
