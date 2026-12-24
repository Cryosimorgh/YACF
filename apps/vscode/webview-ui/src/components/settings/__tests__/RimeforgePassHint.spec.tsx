import { fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { useRimeforgePassPromo } from "@/hooks/useRimeforgePassPromo"
import { StateServiceClient } from "@/services/grpc-client"
import { clearSessionBannerDismissalsForTesting } from "@/utils/sessionBannerDismissals"
import { RimeforgePassHint } from "../RimeforgePassHint"
import { useApiConfigurationHandlers } from "../utils/useApiConfigurationHandlers"

vi.mock("@/hooks/useRimeforgePassPromo", async (importOriginal) => {
	const actual = await importOriginal()
	return {
		...(actual as Record<string, unknown>),
		useRimeforgePassPromo: vi.fn(),
	}
})

vi.mock("@/context/ExtensionStateContext", () => ({
	useExtensionState: vi.fn(),
}))

vi.mock("@/services/grpc-client", () => ({
	StateServiceClient: {
		dismissBanner: vi.fn(() => Promise.resolve({})),
	},
}))

vi.mock("../utils/useApiConfigurationHandlers", () => ({
	useApiConfigurationHandlers: vi.fn(),
}))

const mockHandleModeFieldChange = vi.fn(() => Promise.resolve())

const mockExtensionState = (overrides: Record<string, unknown> = {}) => {
	vi.mocked(useExtensionState).mockReturnValue({
		dismissedBanners: [],
		...overrides,
	} as any)
}

const mockPromo = (overrides: Partial<ReturnType<typeof useRimeforgePassPromo>> = {}) => {
	vi.mocked(useRimeforgePassPromo).mockReturnValue({
		isRimeforgePassEnabled: true,
		...overrides,
	} as any)
}

describe("RimeforgePassHint", () => {
	beforeEach(() => {
		vi.clearAllMocks()
		clearSessionBannerDismissalsForTesting()
		mockPromo()
		vi.mocked(useApiConfigurationHandlers).mockReturnValue({
			handleModeFieldChange: mockHandleModeFieldChange,
		} as any)
		mockExtensionState()
	})

	it("shows the hint for non-RimeforgePass providers", () => {
		render(<RimeforgePassHint currentMode="plan" selectedProvider="anthropic" />)
		expect(screen.getByTestId("rimeforge-pass-settings-hint")).toBeInTheDocument()
	})

	it("selects the RimeforgePass provider for the current mode when clicking Try it", () => {
		render(<RimeforgePassHint currentMode="plan" selectedProvider="anthropic" />)
		fireEvent.click(screen.getByText("Try it"))
		expect(mockHandleModeFieldChange).toHaveBeenCalledWith(
			{ plan: "planModeApiProvider", act: "actModeApiProvider" },
			"rimeforge-pass",
			"plan",
		)
	})

	it("hides the hint when RimeforgePass promotions are disabled (self-hosted or org allowlist)", () => {
		mockPromo({ isRimeforgePassEnabled: false })
		render(<RimeforgePassHint currentMode="plan" selectedProvider="anthropic" />)
		expect(screen.queryByTestId("rimeforge-pass-settings-hint")).not.toBeInTheDocument()
	})

	it("hides the hint when RimeforgePass is already selected", () => {
		render(<RimeforgePassHint currentMode="plan" selectedProvider="rimeforge-pass" />)
		expect(screen.queryByTestId("rimeforge-pass-settings-hint")).not.toBeInTheDocument()
	})

	it("hides the hint once dismissed and persists the dismissal", () => {
		render(<RimeforgePassHint currentMode="plan" selectedProvider="anthropic" />)
		fireEvent.click(screen.getByLabelText("Dismiss RimeforgePass hint"))
		expect(screen.queryByTestId("rimeforge-pass-settings-hint")).not.toBeInTheDocument()
		expect(StateServiceClient.dismissBanner).toHaveBeenCalledWith({ value: "rimeforge-pass-settings-hint-v1" })
	})

	it("stays hidden after a remount within the same session", () => {
		const { unmount } = render(<RimeforgePassHint currentMode="plan" selectedProvider="anthropic" />)
		fireEvent.click(screen.getByLabelText("Dismiss RimeforgePass hint"))
		unmount()
		// Remount before the persisted dismissal has synced back from the host
		render(<RimeforgePassHint currentMode="plan" selectedProvider="anthropic" />)
		expect(screen.queryByTestId("rimeforge-pass-settings-hint")).not.toBeInTheDocument()
	})

	it("stays hidden when a previous dismissal is in extension state", () => {
		mockExtensionState({ dismissedBanners: [{ bannerId: "rimeforge-pass-settings-hint-v1", dismissedAt: 1 }] })
		render(<RimeforgePassHint currentMode="plan" selectedProvider="anthropic" />)
		expect(screen.queryByTestId("rimeforge-pass-settings-hint")).not.toBeInTheDocument()
	})
})
