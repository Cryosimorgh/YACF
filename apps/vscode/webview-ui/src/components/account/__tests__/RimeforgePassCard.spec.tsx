import { fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { useRimeforgePassPromo } from "@/hooks/useRimeforgePassPromo"
import { RimeforgePassCard, RimeforgePassWelcomeCallout } from "../RimeforgePassCard"

vi.mock("@/hooks/useRimeforgePassPromo", async (importOriginal) => {
	const actual = await importOriginal()
	return {
		...(actual as Record<string, unknown>),
		useRimeforgePassPromo: vi.fn(),
	}
})

const mockPromo = (overrides: Partial<ReturnType<typeof useRimeforgePassPromo>> = {}) => {
	vi.mocked(useRimeforgePassPromo).mockReturnValue({
		isRimeforgePassEnabled: true,
		isUsingRimeforgePass: false,
		subscribeUrl: "https://app.rimeforge.bot/onboarding/individual-plan",
		manageSubscriptionUrl: "https://app.rimeforge.bot/dashboard/subscription",
		openSubscribePage: vi.fn(),
		openManageSubscriptionPage: vi.fn(),
		selectRimeforgePassProvider: vi.fn(),
		switchToRimeforgePassProvider: vi.fn(),
		...overrides,
	})
}

describe("RimeforgePassCard", () => {
	beforeEach(() => {
		vi.clearAllMocks()
	})

	it("renders nothing when RimeforgePass promotions are disabled", () => {
		mockPromo({ isRimeforgePassEnabled: false })
		render(<RimeforgePassCard />)
		expect(screen.queryByTestId("rimeforge-pass-card")).not.toBeInTheDocument()
	})

	it("promotes RimeforgePass when the user is not on the RimeforgePass provider", () => {
		mockPromo()
		render(<RimeforgePassCard />)
		expect(screen.getByText("Get RimeforgePass")).toBeInTheDocument()
		expect(screen.getByText("Use RimeforgePass Provider")).toBeInTheDocument()
		expect(screen.queryByText("Manage Subscription")).not.toBeInTheDocument()
	})

	it("switches to the RimeforgePass provider on click", () => {
		const switchToRimeforgePassProvider = vi.fn().mockResolvedValue(undefined)
		mockPromo({ switchToRimeforgePassProvider })
		render(<RimeforgePassCard />)
		fireEvent.click(screen.getByText("Use RimeforgePass Provider"))
		expect(switchToRimeforgePassProvider).toHaveBeenCalledTimes(1)
	})

	it("links to subscription management when already using RimeforgePass", () => {
		mockPromo({ isUsingRimeforgePass: true })
		render(<RimeforgePassCard />)
		expect(screen.getByText("Manage Subscription")).toBeInTheDocument()
		expect(screen.queryByText("Get RimeforgePass")).not.toBeInTheDocument()
	})
})

describe("RimeforgePassWelcomeCallout", () => {
	beforeEach(() => {
		vi.clearAllMocks()
	})

	it("renders nothing when RimeforgePass promotions are disabled", () => {
		mockPromo({ isRimeforgePassEnabled: false })
		render(<RimeforgePassWelcomeCallout />)
		expect(screen.queryByTestId("rimeforge-pass-welcome-callout")).not.toBeInTheDocument()
	})

	it("mentions RimeforgePass when promotions are enabled", () => {
		mockPromo()
		render(<RimeforgePassWelcomeCallout />)
		expect(screen.getByTestId("rimeforge-pass-welcome-callout")).toHaveTextContent("RimeforgePass")
	})
})
