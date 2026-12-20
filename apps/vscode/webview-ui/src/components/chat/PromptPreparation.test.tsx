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
		fireEvent.click(screen.getByText("Use rewrite"))
		expect(draft()).toBe("Edited\n\nFindings")
		fireEvent.click(screen.getByText("Undo"))
		fireEvent.click(screen.getByText("Undo"))
		expect(draft()).toBe("Original")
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
		expect(screen.queryByText("Use rewrite")).toBeNull()
		expect(draft()).toBe("Change")
	})
})
