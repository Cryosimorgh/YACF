import { describe, expect, it, vi } from "vitest"

vi.mock("@/services/grpc-client", () => ({
	UiServiceClient: {
		openUrl: vi.fn(() => Promise.resolve({})),
	},
}))

import { buildRimeforgePassSubscribeUrl, buildRimeforgePassSubscriptionPageUrl } from "../rimeforgePassSubscribe"

describe("RimeforgePass subscription URLs", () => {
	it("falls back to the default app base URL", () => {
		expect(buildRimeforgePassSubscribeUrl(undefined)).toBe("https://app.rimeforge.bot/onboarding/individual-plan")
		expect(buildRimeforgePassSubscriptionPageUrl(undefined)).toBe(
			"https://app.rimeforge.bot/dashboard/subscription?personal=true",
		)
	})

	it("preserves a path-prefixed app base URL", () => {
		expect(buildRimeforgePassSubscribeUrl("https://proxy.example.com/rimeforge")).toBe(
			"https://proxy.example.com/rimeforge/onboarding/individual-plan",
		)
		expect(buildRimeforgePassSubscriptionPageUrl("https://proxy.example.com/rimeforge")).toBe(
			"https://proxy.example.com/rimeforge/dashboard/subscription?personal=true",
		)
	})

	it("trims trailing slashes from the base URL", () => {
		expect(buildRimeforgePassSubscribeUrl("https://app.rimeforge.bot/")).toBe(
			"https://app.rimeforge.bot/onboarding/individual-plan",
		)
	})
})
