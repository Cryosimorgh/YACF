import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { YacfApiProfiles } from "./YacfApiProfiles"

const rpc = vi.hoisted(() =>
	vi.fn(async (req: { action: string }) => ({
		activeId: "",
		profiles: [],
		discoveredModelIds: req.action === "discover" ? ["private-model"] : [],
	})),
)
vi.mock("@/services/grpc-client", () => ({ ModelsServiceClient: { manageYacfProfiles: rpc } }))
vi.mock("@vscode/webview-ui-toolkit/react", () => ({
	VSCodeButton: ({ children, appearance: _appearance, ...props }: React.ComponentProps<"button"> & { appearance?: string }) => (
		<button {...props}>{children}</button>
	),
}))

describe("API profile connection method", () => {
	it("discovers remote models using relay and pairing credentials, then saves the selected model", async () => {
		render(<YacfApiProfiles />)
		await waitFor(() => expect(screen.getByText("Add API")).not.toBeDisabled())
		fireEvent.click(screen.getByText("Add API"))
		fireEvent.change(screen.getByLabelText("Connection method"), { target: { value: "relay" } })
		const endpoint = screen.getByLabelText("Relay server URL")
		fireEvent.change(endpoint, { target: { value: "https://" } })
		expect(endpoint).toHaveValue("https://")
		fireEvent.change(endpoint, { target: { value: "https://relay.example:8789" } })
		fireEvent.change(screen.getByLabelText("Client pairing credentials (JSON)"), {
			target: { value: '{"Account":"fixture"}' },
		})
		await screen.findByText("1 model(s) found", {}, { timeout: 3000 })
		expect(rpc).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "discover",
				apiKey: '{"Account":"fixture"}',
				profile: expect.objectContaining({
					baseUrl: "https://rimeforge-relay.invalid/https%3A%2F%2Frelay.example%3A8789/v1",
				}),
			}),
		)
		fireEvent.click(screen.getByText("Save and use"))
		await waitFor(() =>
			expect(rpc).toHaveBeenCalledWith(
				expect.objectContaining({
					action: "save",
					profile: expect.objectContaining({ modelId: "private-model" }),
				}),
			),
		)
	})
	it("keeps the direct profile available and clears pairing on mode switch", async () => {
		render(<YacfApiProfiles />)
		await waitFor(() => expect(screen.getByText("Add API")).not.toBeDisabled())
		fireEvent.click(screen.getByText("Add API"))
		const method = screen.getByLabelText("Connection method")
		expect(method).toHaveValue("direct")
		fireEvent.change(method, { target: { value: "relay" } })
		fireEvent.change(screen.getByLabelText("Client pairing credentials (JSON)"), { target: { value: "private" } })
		fireEvent.change(method, { target: { value: "direct" } })
		expect(screen.getByLabelText("API key")).toHaveValue("")
		expect(screen.getByLabelText("Base URL")).toHaveValue("")
	})
})
