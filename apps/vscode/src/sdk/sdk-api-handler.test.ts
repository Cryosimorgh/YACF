// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { CORE_BUILD_VERSION } from "@rimeforge/core"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { version as extensionVersion } from "../../package.json"
import { buildSdkProviderConfig } from "./sdk-api-handler"

const mocks = vi.hoisted(() => {
	const providerSettingsManager = {
		getProviderSettings: vi.fn(),
	}
	return {
		getProviderSettingsManager: vi.fn(() => providerSettingsManager),
		providerSettingsManager,
	}
})

vi.mock("./provider-migration", () => ({
	getProviderSettingsManager: mocks.getProviderSettingsManager,
}))

vi.mock("@shared/services/Logger", () => ({
	Logger: {
		warn: vi.fn(),
	},
}))

describe("buildSdkProviderConfig", () => {
	beforeEach(() => {
		vi.clearAllMocks()
	})

	it("uses shared Rimeforge OAuth credentials for RimeforgePass direct handlers", () => {
		mocks.providerSettingsManager.getProviderSettings.mockImplementation((providerId: string) => {
			if (providerId !== "rimeforge") {
				return undefined
			}
			return {
				provider: "rimeforge",
				auth: {
					accessToken: "workos:shared-rimeforge-token",
					refreshToken: "refresh-token",
				},
			}
		})

		const providerConfig = buildSdkProviderConfig(
			{
				actModeApiProvider: "rimeforge-pass",
				actModeRimeforgePassModelId: "rimeforge-pass/glm-5.2",
			},
			"act",
		)

		expect(providerConfig).toMatchObject({
			providerId: "rimeforge-pass",
			modelId: "rimeforge-pass/glm-5.2",
			apiKey: "workos:shared-rimeforge-token",
		})
		expect(mocks.providerSettingsManager.getProviderSettings).toHaveBeenCalledWith("rimeforge")
	})

	it("uses provider-specific settings for SDK-backed direct handlers", () => {
		mocks.providerSettingsManager.getProviderSettings.mockImplementation((providerId: string) => {
			if (providerId !== "v0") {
				return undefined
			}
			return {
				provider: "v0",
				apiKey: "v0-key",
			}
		})

		const providerConfig = buildSdkProviderConfig(
			{
				actModeApiProvider: "v0",
				actModeApiModelId: "v0-1.5-md",
			},
			"act",
		)

		expect(providerConfig).toMatchObject({
			providerId: "v0",
			modelId: "v0-1.5-md",
			apiKey: "v0-key",
		})
		expect(mocks.providerSettingsManager.getProviderSettings).toHaveBeenCalledWith("v0")
	})

	it("forwards the Ollama request timeout and context window to standalone handlers", () => {
		mocks.providerSettingsManager.getProviderSettings.mockReturnValue(undefined)

		const providerConfig = buildSdkProviderConfig(
			{
				actModeApiProvider: "ollama",
				actModeOllamaModelId: "qwen2.5:7b",
				requestTimeoutMs: 45_000,
				ollamaApiOptionsCtxNum: "16384",
			},
			"act",
		)

		expect(providerConfig).toMatchObject({
			providerId: "ollama",
			modelId: "qwen2.5:7b",
			timeoutMs: 45_000,
			modelInfo: { id: "qwen2.5:7b", contextWindow: 16384 },
		})
	})

	it("attaches the Rimeforge surface headers for Rimeforge billing providers", () => {
		mocks.providerSettingsManager.getProviderSettings.mockReturnValue({
			provider: "rimeforge",
			apiKey: "rimeforge-token",
		})

		const providerConfig = buildSdkProviderConfig(
			{
				actModeApiProvider: "rimeforge",
				actModeApiModelId: "deepseek/deepseek-v4-flash",
			},
			"act",
			{
				client: {
					name: "VSCode Extension",
					version: "4.1.16",
					platform: "Visual Studio Code",
					platformVersion: "1.109.0",
					isMultiRoot: false,
				},
			},
		)

		expect(providerConfig.headers).toMatchObject({
			"HTTP-Referer": "https://rimeforge.bot",
			"X-Title": "Rimeforge",
			"User-Agent": "Rimeforge/4.1.16",
			"X-IS-MULTIROOT": "false",
			"X-CLIENT-TYPE": "VSCode Extension",
			"X-CLIENT-VERSION": "4.1.16",
			"X-PLATFORM": "Visual Studio Code",
			"X-PLATFORM-VERSION": "1.109.0",
		})
		// A standalone handler is not a task, so no task id is claimed.
		expect(providerConfig.headers && "X-Task-ID" in providerConfig.headers).toBe(false)
	})

	it("attaches the Rimeforge surface headers for RimeforgePass", () => {
		mocks.providerSettingsManager.getProviderSettings.mockReturnValue({
			provider: "rimeforge",
			auth: { accessToken: "workos:shared-rimeforge-token" },
		})

		const providerConfig = buildSdkProviderConfig(
			{
				actModeApiProvider: "rimeforge-pass",
				actModeRimeforgePassModelId: "rimeforge-pass/glm-5.2",
			},
			"act",
		)

		// Without a resolved host context the extension's own identity is used.
		expect(providerConfig.headers).toMatchObject({
			"X-CLIENT-TYPE": "VSCode Extension",
			"X-CLIENT-VERSION": extensionVersion,
			"X-CORE-VERSION": CORE_BUILD_VERSION,
			"User-Agent": `Rimeforge/${extensionVersion}`,
		})
	})

	it("does not attach Rimeforge surface headers to other providers, but keeps their stored headers", () => {
		mocks.providerSettingsManager.getProviderSettings.mockReturnValue({
			provider: "anthropic",
			apiKey: "sk-ant",
			headers: { "x-custom": "kept" },
		})

		const providerConfig = buildSdkProviderConfig(
			{
				actModeApiProvider: "anthropic",
				actModeApiModelId: "claude-sonnet-5",
			},
			"act",
		)

		expect(providerConfig.headers).toEqual({ "x-custom": "kept" })
	})

	it("omits timeoutMs for Ollama when no explicit timeout is configured", () => {
		mocks.providerSettingsManager.getProviderSettings.mockReturnValue(undefined)

		const providerConfig = buildSdkProviderConfig(
			{
				actModeApiProvider: "ollama",
				actModeOllamaModelId: "qwen2.5:7b",
			},
			"act",
		)

		expect(providerConfig.providerId).toBe("ollama")
		expect("timeoutMs" in providerConfig).toBe(false)
	})
})
