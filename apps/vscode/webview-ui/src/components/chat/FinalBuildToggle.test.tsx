import { fireEvent, render, screen, waitFor, cleanup } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import FinalBuildToggle from "./FinalBuildToggle"

const rpc = vi.hoisted(() => vi.fn())
vi.mock("@/services/grpc-client", () => ({ UiServiceClient: { manageYacfUpdates: rpc } }))
afterEach(cleanup)
describe("Require final build", () => {
	it.each([true, false])("loads and saves real host preference (composer=%s)", async (composer) => {
		let enabled = true
		rpc.mockImplementation(async ({ value }) => {
			if (value === "final-verification:off") enabled = false
			if (value === "final-verification:on") enabled = true
			return { value: JSON.stringify({ enabled }) }
		})
		const { unmount } = render(<FinalBuildToggle composer={composer} />)
		const input = screen.getByRole("checkbox", { name: "Require final build" }) as HTMLInputElement
		await waitFor(() => expect(input.checked).toBe(true))
		fireEvent.click(input)
		await waitFor(() => expect(input.checked).toBe(false))
		expect(rpc).toHaveBeenCalledWith({ value: "final-verification:off" })
		unmount()
		render(<FinalBuildToggle composer={composer} />)
		const reopened = screen.getByRole("checkbox", { name: "Require final build" }) as HTMLInputElement
		await waitFor(() => expect(reopened.disabled).toBe(false))
		expect(reopened.checked).toBe(false)
		fireEvent.click(reopened)
		await waitFor(() => expect(reopened.checked).toBe(true))
	})
})
