import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { getRequireFinalBuild, manageFinalVerification } from "./final-verification-setting"

const native = vi.hoisted(() => ({ enabled: true, update: vi.fn() }))
vi.mock("vscode", () => ({
	ConfigurationTarget: { Global: 1 },
	workspace: { getConfiguration: () => ({ get: () => native.enabled, update: native.update }) },
}))
describe("final verification setting", () => {
	let saved: boolean
	const controller = {
		stateManager: {
			getGlobalStateKey: vi.fn(() => saved),
			setGlobalState: vi.fn((_key, value: boolean) => { saved = value }),
			flushPendingState: vi.fn(async () => {}),
		},
		handleFinalVerificationChanged: vi.fn(),
	}
	beforeEach(() => {
		vi.clearAllMocks()
		saved = true
		native.enabled = true
		native.update.mockImplementation(async (_key, value: boolean) => { native.enabled = value })
	})
	afterEach(() => vi.unstubAllEnvs())
	it("changes the same native application setting used by the session factory", async () => {
		vi.stubEnv("IS_STANDALONE", "false")
		expect(await manageFinalVerification(controller as never, "get")).toEqual({ enabled: true })
		expect(await manageFinalVerification(controller as never, "off")).toEqual({ enabled: false })
		expect(native.update).toHaveBeenCalledWith("verification.requireFinalBuild", false, 1)
		expect(await getRequireFinalBuild(controller.stateManager as never)).toBe(false)
		expect(controller.handleFinalVerificationChanged).toHaveBeenCalledTimes(1)
		expect(await manageFinalVerification(controller as never, "on")).toEqual({ enabled: true })
	})
	it("saves and reloads the standalone setting without calling VS Code", async () => {
		vi.stubEnv("IS_STANDALONE", "true")
		expect(await manageFinalVerification(controller as never, "get")).toEqual({ enabled: true })
		expect(await manageFinalVerification(controller as never, "off")).toEqual({ enabled: false })
		expect(controller.stateManager.flushPendingState).toHaveBeenCalled()
		expect(await getRequireFinalBuild(controller.stateManager as never)).toBe(false)
		expect(native.update).not.toHaveBeenCalled()
		expect(controller.handleFinalVerificationChanged).toHaveBeenCalledTimes(1)
		expect(await manageFinalVerification(controller as never, "off")).toEqual({ enabled: false })
		expect(controller.handleFinalVerificationChanged).toHaveBeenCalledTimes(1)
	})
	it("rejects invalid actions without changing the setting", async () => {
		vi.stubEnv("IS_STANDALONE", "true")
		await expect(manageFinalVerification(controller as never, "unexpected")).rejects.toThrow("Invalid")
		expect(controller.handleFinalVerificationChanged).not.toHaveBeenCalled()
	})
})
