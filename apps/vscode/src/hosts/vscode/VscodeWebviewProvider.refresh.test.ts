import { describe, expect, it, vi } from "vitest"
import type * as vscode from "vscode"
import type { PostMessageToWebview } from "@/core/controller/grpc-handler"
import type { GrpcRequest } from "@/shared/WebviewMessage"
import { VscodeWebviewProvider } from "./VscodeWebviewProvider"

const mocks = vi.hoisted(() => ({
	controller: { task: { id: "live-task" }, postStateToWebview: vi.fn(async () => {}), dispose: vi.fn() },
	cancel: vi.fn(),
	handle: vi.fn(),
	focus: vi.fn(async () => {}),
	htmlCount: 0,
}))

vi.mock("@core/webview", () => ({
	WebviewProvider: class {
		controller = mocks.controller
		constructor(readonly context: unknown) {}
		getHtmlContent() {
			return "document-" + ++mocks.htmlCount
		}
		async getHMRHtmlContent() {
			return this.getHtmlContent()
		}
		async dispose() {
			mocks.controller.dispose()
		}
	},
}))
vi.mock("vscode", () => ({
	ExtensionMode: { Development: 2 },
	Uri: { file: (value: string) => value },
	commands: { executeCommand: mocks.focus },
}))
vi.mock("@/hosts/host-provider", () => ({ HostProvider: { get: () => ({ extensionFsPath: "/extension" }) } }))
vi.mock("@/registry", () => ({ ExtensionRegistryInfo: { views: { Sidebar: "rimeforge.SidebarProvider" } } }))
vi.mock("@/services/telemetry", () => ({ telemetryService: { capturePanelOpened: vi.fn() } }))
vi.mock("@/shared/services/Logger", () => ({ Logger: { log: vi.fn(), error: vi.fn() } }))
vi.mock("@core/controller/ui/subscribeToShowWebview", () => ({ sendShowWebviewEvent: vi.fn() }))
vi.mock("./rimeforge-desktop-speech", () => ({
	DesktopSpeech: class {
		stop() {}
	},
}))
vi.mock("@/core/controller/grpc-handler", () => ({
	getRequestRegistry: () => ({ cancelRequest: mocks.cancel }),
	handleGrpcRequest: mocks.handle,
	handleGrpcRequestCancel: vi.fn(),
}))

describe("VS Code renderer-only refresh", () => {
	it("keeps the same live controller and model request, discards old responses and restores a fresh observer", async () => {
		const postMessage = vi.fn(async () => true)
		const event = () => ({ dispose: () => {} })
		const view = {
			visible: true,
			webview: { html: "", options: {}, postMessage, onDidReceiveMessage: event },
			onDidChangeVisibility: event,
			onDidDispose: event,
		}
		const provider = new VscodeWebviewProvider({ extensionMode: 1 } as never)
		await provider.resolveWebviewView(view as unknown as vscode.WebviewView)
		const task = provider.controller.task
		const originalHtml = view.webview.html
		const observers = new Map<string, PostMessageToWebview>()
		let releaseModel!: () => void
		const model = new Promise<void>((resolve) => {
			releaseModel = resolve
		})
		mocks.handle.mockImplementation(async (_controller: unknown, post: PostMessageToWebview, request: GrpcRequest) => {
			if (request.method === "startTask") await model
			else observers.set(request.request_id, post)
		})
		const rpc = (id: string, method: string, isStreaming = true) =>
			provider.handleWebviewMessage({
				type: "grpc_request",
				grpc_request: {
					request_id: id,
					method,
					is_streaming: isStreaming,
					service: "test",
					message: {},
				},
			})
		await rpc("old", "subscribeToState")
		const running = rpc("model", "startTask", false)
		await provider.refreshWebview()
		expect(view.webview.html).not.toBe(originalHtml)
		expect(provider.controller.task).toBe(task)
		expect(mocks.controller.dispose).not.toHaveBeenCalled()
		expect(mocks.cancel.mock.calls).toEqual([["old"]])
		await rpc("new", "subscribeToState")
		const response = { type: "grpc_response", grpc_response: { request_id: "old", message: {} } } as const
		expect(await observers.get("old")!(response)).toBe(false)
		expect(postMessage).not.toHaveBeenCalled()
		expect(
			await observers.get("new")!({ ...response, grpc_response: { ...response.grpc_response, request_id: "new" } }),
		).toBe(true)
		expect(postMessage).toHaveBeenCalledTimes(1)
		releaseModel()
		await running
		expect(mocks.cancel).not.toHaveBeenCalledWith("model")
		expect(mocks.handle.mock.calls.filter((call) => call[2].method === "startTask")).toHaveLength(1)
		await provider.dispose()
		expect(mocks.cancel).toHaveBeenCalledWith("new")
	})
})
