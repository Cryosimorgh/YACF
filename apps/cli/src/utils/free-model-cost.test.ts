// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import type { AgentEvent } from "@rimeforge/core";
import { setRimeforgeClientIdentity } from "@rimeforge/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerRimeforgeClientIdentity } from "./rimeforge-client-identity";
import {
	clearRimeforgeFreeModelCostCache,
	shouldZeroRimeforgeFreeModelCost,
	zeroCliAgentEventCost,
	zeroCliUsageCost,
} from "./free-model-cost";

afterEach(() => {
	clearRimeforgeFreeModelCostCache();
	setRimeforgeClientIdentity(undefined);
	vi.unstubAllGlobals();
});

describe("shouldZeroRimeforgeFreeModelCost", () => {
	it("uses the Rimeforge free model list", async () => {
		const fetchMock = vi.fn(
			async (_input: Parameters<typeof fetch>[0], _init?: RequestInit) => {
				return new Response(
					JSON.stringify({
						free: [{ id: "deepseek/deepseek-v4-flash" }],
					}),
					{ status: 200, headers: { "content-type": "application/json" } },
				);
			},
		);
		vi.stubGlobal("fetch", fetchMock);

		await expect(
			shouldZeroRimeforgeFreeModelCost({
				providerId: "rimeforge",
				modelId: "deepseek/deepseek-v4-flash",
				baseUrl: "https://rimeforge.test/api/v1",
			}),
		).resolves.toBe(true);

		expect(fetchMock.mock.calls[0]?.[0]).toBe(
			"https://rimeforge.test/api/v1/ai/rimeforge/recommended-models",
		);
	});

	it("identifies the CLI client on the free model request", async () => {
		const fetchMock = vi.fn(
			async (_input: Parameters<typeof fetch>[0], _init?: RequestInit) => {
				return new Response(JSON.stringify({ free: [] }), {
					status: 200,
					headers: { "content-type": "application/json" },
				});
			},
		);
		vi.stubGlobal("fetch", fetchMock);
		registerRimeforgeClientIdentity("rimeforge-cli");

		await shouldZeroRimeforgeFreeModelCost({
			providerId: "rimeforge",
			modelId: "deepseek/deepseek-v4-flash",
			baseUrl: "https://rimeforge.test/api/v1",
		});

		expect(fetchMock.mock.calls[0]?.[1]?.headers).toMatchObject({
			"X-CLIENT-TYPE": "rimeforge-cli",
		});
	});

	it("matches rimeforge-free model ids from the free endpoint bucket exactly", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => {
				return new Response(
					JSON.stringify({
						free: [{ id: "rimeforge-free/deepseek-v4-flash" }],
					}),
					{ status: 200, headers: { "content-type": "application/json" } },
				);
			}),
		);

		await expect(
			shouldZeroRimeforgeFreeModelCost({
				providerId: "rimeforge",
				modelId: "rimeforge-free/deepseek-v4-flash",
				baseUrl: "https://rimeforge.test/api/v1",
			}),
		).resolves.toBe(true);

		await expect(
			shouldZeroRimeforgeFreeModelCost({
				providerId: "rimeforge-pass",
				modelId: "deepseek-v4-flash",
				baseUrl: "https://rimeforge.test/api/v1",
			}),
		).resolves.toBe(false);
	});

	it("does not zero non-Rimeforge providers", async () => {
		const fetchMock = vi.fn();
		vi.stubGlobal("fetch", fetchMock);

		await expect(
			shouldZeroRimeforgeFreeModelCost({
				providerId: "openrouter",
				modelId: "deepseek/deepseek-v4-flash",
				baseUrl: "https://rimeforge.test/api/v1",
			}),
		).resolves.toBe(false);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("zeros cost of free models selected on the rimeforge-pass provider", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => {
				return new Response(
					JSON.stringify({
						free: [{ id: "deepseek/deepseek-v4-flash" }],
					}),
					{ status: 200, headers: { "content-type": "application/json" } },
				);
			}),
		);

		await expect(
			shouldZeroRimeforgeFreeModelCost({
				providerId: "rimeforge-pass",
				modelId: "deepseek/deepseek-v4-flash",
				baseUrl: "https://rimeforge.test/api/v1",
			}),
		).resolves.toBe(true);

		// subscription (rimeforge-pass/...) models are not in the free bucket
		await expect(
			shouldZeroRimeforgeFreeModelCost({
				providerId: "rimeforge-pass",
				modelId: "rimeforge-pass/glm-5.1",
				baseUrl: "https://rimeforge.test/api/v1",
			}),
		).resolves.toBe(false);
	});

	it("does not match a paid model by only the final path segment", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => {
				return new Response(
					JSON.stringify({
						free: [{ id: "deepseek/deepseek-v4-flash" }],
					}),
					{ status: 200, headers: { "content-type": "application/json" } },
				);
			}),
		);

		await expect(
			shouldZeroRimeforgeFreeModelCost({
				providerId: "rimeforge",
				modelId: "acme/deepseek-v4-flash",
				baseUrl: "https://rimeforge.test/api/v1",
			}),
		).resolves.toBe(false);
	});

	it("retries after a failed free model list fetch", async () => {
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(new Response("unavailable", { status: 503 }))
			.mockResolvedValueOnce(
				new Response(
					JSON.stringify({
						free: [{ id: "deepseek/deepseek-v4-flash" }],
					}),
					{ status: 200, headers: { "content-type": "application/json" } },
				),
			);
		vi.stubGlobal("fetch", fetchMock);

		await expect(
			shouldZeroRimeforgeFreeModelCost({
				providerId: "rimeforge",
				modelId: "deepseek/deepseek-v4-flash",
				baseUrl: "https://rimeforge.test/api/v1",
			}),
		).resolves.toBe(false);
		await expect(
			shouldZeroRimeforgeFreeModelCost({
				providerId: "rimeforge",
				modelId: "deepseek/deepseek-v4-flash",
				baseUrl: "https://rimeforge.test/api/v1",
			}),
		).resolves.toBe(true);
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});
});

describe("zeroCliUsageCost", () => {
	it("zeros total cost while preserving token usage", () => {
		expect(
			zeroCliUsageCost(
				{
					inputTokens: 10,
					outputTokens: 5,
					totalCost: 0.001,
				},
				true,
			),
		).toEqual({
			inputTokens: 10,
			outputTokens: 5,
			totalCost: 0,
		});
	});
});

describe("zeroCliAgentEventCost", () => {
	it("zeros usage event cost fields", () => {
		const event = {
			type: "usage",
			inputTokens: 10,
			outputTokens: 5,
			cost: 0.001,
			totalCost: 0.001,
		} as AgentEvent;

		expect(zeroCliAgentEventCost(event, true)).toMatchObject({
			cost: 0,
			totalCost: 0,
		});
	});

	it("zeros done event usage cost", () => {
		const event = {
			type: "done",
			reason: "completed",
			text: "ok",
			iterations: 1,
			usage: {
				inputTokens: 10,
				outputTokens: 5,
				totalCost: 0.001,
			},
		} as AgentEvent;

		expect(zeroCliAgentEventCost(event, true)).toMatchObject({
			usage: { totalCost: 0 },
		});
	});
});
