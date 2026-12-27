import { afterEach, describe, expect, it, vi } from "vitest";
import { createWebFetchExecutor } from "./web-fetch";

const context = { agentId: "test", conversationId: "test", iteration: 1 };
afterEach(() => vi.unstubAllGlobals());

describe("web fetch executor", () => {
	it("reports DNS failures without leaking raw network errors", async () => {
		vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("private URL", { cause: { code: "ENOTFOUND" } }); }));
		await expect(createWebFetchExecutor()("https://example.invalid", "read", context)).rejects.toThrow("hostname could not be resolved");
	});
	it("times out if headers arrive but the body stalls", async () => {
		vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => new Response(new ReadableStream({
			start(controller) {
				init.signal?.addEventListener("abort", () => controller.error(new DOMException("aborted", "AbortError")), { once: true });
			},
		}))));
		await expect(createWebFetchExecutor({ timeoutMs: 25 })("https://example.test", "read", context)).rejects.toThrow("timed out");
	});
	it("does not start a network request after cancellation", async () => {
		const abort = new AbortController();
		abort.abort();
		const fetchMock = vi.fn(async (_url: string, init: RequestInit) => { init.signal?.throwIfAborted(); return new Response("data"); });
		vi.stubGlobal("fetch", fetchMock);
		await expect(createWebFetchExecutor()("https://example.test", "read", { ...context, signal: abort.signal })).rejects.toThrow();
		expect(fetchMock).not.toHaveBeenCalled();
	});
});
