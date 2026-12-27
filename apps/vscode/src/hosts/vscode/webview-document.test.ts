import { describe, expect, it, vi } from "vitest"
import type { GrpcRequest } from "@/shared/WebviewMessage"
import { WebviewDocument } from "./webview-document"

function request(id: string, method: string, isStreaming = true): GrpcRequest {
	return { request_id: id, method, is_streaming: isStreaming, service: "test", message: {} }
}

describe("webview document refresh", () => {
	it("retires only UI observers while a model turn continues through repeated refreshes", async () => {
		const cancel = vi.fn()
		const task = { tokens: [] as string[], started: 1, cancelled: false }
		const stream = async () => {
			task.tokens.push("before")
			await Promise.resolve()
			task.tokens.push("during")
			await Promise.resolve()
			task.tokens.push("after")
		}
		const first = new WebviewDocument(cancel)
		first.observe(request("state", "subscribeToState"))
		first.observe(request("partial", "subscribeToPartialMessage"))
		expect(first.observe(request("model", "startTask", false))).toBe(false)
		expect(first.observe(request("model-stream", "runTask"))).toBe(false)
		const running = stream()
		first.retire()
		const second = new WebviewDocument(cancel)
		second.observe(request("state2", "subscribeToState"))
		await Promise.resolve()
		second.retire()
		const third = new WebviewDocument(cancel)
		third.observe(request("state3", "subscribeToState"))
		await running
		expect(task.tokens).toEqual(["before", "during", "after"])
		expect(task.started).toBe(1)
		expect(task.cancelled).toBe(false)
		expect(first.active).toBe(false)
		expect(third.active).toBe(true)
		expect(cancel.mock.calls).toEqual([["state"], ["partial"], ["state2"]])
	})

	it("cleans up late observer registration and does not retain explicitly cancelled observers", () => {
		const cancel = vi.fn()
		const document = new WebviewDocument(cancel)
		document.observe(request("late", "subscribeToState"))
		document.observe(request("cancelled", "subscribeToPartialMessage"))
		document.forget("cancelled")
		document.retire()
		document.retire()
		document.finishRegistration("late")
		expect(cancel.mock.calls).toEqual([["late"], ["late"]])
		expect(document.observe(request("ignored", "subscribeToState"))).toBe(false)
	})
})
