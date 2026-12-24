import { toProtobufModelInfo } from "@shared/proto-conversions/models/typeConversion"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { useDynamicProviderSelection } from "@/hooks/useDynamicProviderSelection"
import { useProviderConfig } from "@/hooks/useProviderConfig"
import { useProviderModels } from "@/hooks/useProviderModels"
import RimeforgeModelPicker from "./RimeforgeModelPicker"

const mocks = vi.hoisted(() => ({
	commitSelection: vi.fn(async () => undefined),
	writeProviderConfig: vi.fn(async () => undefined),
	updateApiConfigurationProto: vi.fn(async () => undefined),
	makeUnaryRequest: vi.fn(async () => ({
		recommended: [
			{
				id: "rimeforge-next",
				name: "Rimeforge Next",
				description: "Next Rimeforge model",
				tags: ["recommended"],
			},
		],
		free: [],
	})),
	toggleFavoriteModel: vi.fn(async () => undefined),
}))

vi.mock("@/context/ExtensionStateContext", () => ({
	useExtensionState: vi.fn(),
}))

vi.mock("@/hooks/useDynamicProviderSelection", () => ({
	useDynamicProviderSelection: vi.fn(),
}))

vi.mock("@/hooks/useProviderModels", () => ({
	useProviderModels: vi.fn(),
}))

vi.mock("@/hooks/useProviderConfig", () => ({
	useProviderConfig: vi.fn(),
}))

vi.mock("@/services/grpc-client", () => ({
	ModelsServiceClient: {
		makeUnaryRequest: mocks.makeUnaryRequest,
		updateApiConfigurationProto: mocks.updateApiConfigurationProto,
	},
	StateServiceClient: {
		toggleFavoriteModel: mocks.toggleFavoriteModel,
	},
}))

describe("RimeforgeModelPicker", () => {
	beforeEach(() => {
		vi.clearAllMocks()

		vi.mocked(useExtensionState).mockReturnValue({
			apiConfiguration: {
				actModeRimeforgeModelId: "rimeforge-default",
				actModeRimeforgeModelInfo: {
					name: "Rimeforge Default",
					supportsPromptCache: true,
				},
			},
			favoritedModelIds: [],
			planActSeparateModelsSetting: true,
		} as ReturnType<typeof useExtensionState>)

		vi.mocked(useProviderModels).mockReturnValue({
			models: {
				"rimeforge-default": { name: "Rimeforge Default", supportsPromptCache: true },
				"rimeforge-next": {
					name: "Rimeforge Next",
					supportsPromptCache: true,
					contextWindow: 128_000,
				},
			},
			defaultModelId: "rimeforge-default",
			isLoading: false,
			isStale: false,
			error: undefined,
			refresh: vi.fn(),
			fingerprint: "fingerprint",
		})

		vi.mocked(useProviderConfig).mockReturnValue({
			config: undefined,
			write: mocks.writeProviderConfig,
			commitSelection: mocks.commitSelection,
		})

		vi.mocked(useDynamicProviderSelection).mockReturnValue({
			selectedModelId: "rimeforge-default",
			selectedModelInfo: { name: "Rimeforge Default", supportsPromptCache: true },
			hideUsageCost: false,
		})
	})

	it("commits Rimeforge model selections through provider config so providers.json is updated", async () => {
		render(<RimeforgeModelPicker currentMode="act" />)

		// Featured cards render the display name from the RPC, but selection
		// still commits the underlying model id.
		fireEvent.click(await screen.findByText("Rimeforge Next"))

		await waitFor(() => expect(mocks.commitSelection).toHaveBeenCalledTimes(1))
		expect(mocks.commitSelection).toHaveBeenCalledWith("act", {
			providerId: "rimeforge",
			modelId: "rimeforge-next",
		})
	})

	it("edits the cloud selection without touching the Plan/Act model", async () => {
		const onChange = vi.fn()
		render(
			<RimeforgeModelPicker
				cloudSelection={{ modelId: "rimeforge-default", onChange, includeRimeforgePass: true }}
				currentMode="act"
			/>,
		)

		fireEvent.click(await screen.findByText("Rimeforge Next"))

		expect(onChange).toHaveBeenCalledWith("rimeforge-next")
		expect(mocks.commitSelection).not.toHaveBeenCalled()
		expect(mocks.updateApiConfigurationProto).not.toHaveBeenCalled()
	})

	it("offers the cloud catalogs as Usage-Billing, RimeforgePass and RimeforgeFree tabs", async () => {
		mocks.makeUnaryRequest.mockResolvedValueOnce({
			recommended: [{ id: "rimeforge-next", name: "Rimeforge Next", description: "", tags: [] }],
			free: [{ id: "local-free", name: "Local Free", description: "", tags: [] }],
			rimeforgePass: [{ id: "rimeforge-pass/glm-5.3", name: "GLM 5.3", description: "", tags: [] }],
			rimeforgeCloud: [
				{ id: "rimeforge-cloud/deepseek-v4.1-flash", name: "DeepSeek V4.1 Flash", description: "", tags: [] },
			],
		})
		const onChange = vi.fn()
		const { rerender } = render(
			<RimeforgeModelPicker
				cloudSelection={{
					modelId: "rimeforge-pass/glm-5.3",
					onChange,
					includeRimeforgePass: true,
					rimeforgePassNotice: <p>Subscribe to RimeforgePass</p>,
				}}
				currentMode="act"
			/>,
		)

		// Opens on the tab holding the selected model.
		expect(await screen.findByText("GLM 5.3")).toBeInTheDocument()
		expect(screen.getByText("Usage-Billing")).toBeInTheDocument()
		expect(screen.queryByText("Free")).not.toBeInTheDocument()
		expect(screen.getByText("Subscribe to RimeforgePass")).toBeInTheDocument()

		fireEvent.click(screen.getByText("RimeforgeFree"))
		expect(screen.queryByText("Subscribe to RimeforgePass")).not.toBeInTheDocument()
		fireEvent.click(screen.getByText("DeepSeek V4.1 Flash"))
		expect(onChange).toHaveBeenCalledWith("rimeforge-cloud/deepseek-v4.1-flash")

		// Organization accounts don't get RimeforgePass.
		rerender(
			<RimeforgeModelPicker
				cloudSelection={{ modelId: "rimeforge-next", onChange, includeRimeforgePass: false }}
				currentMode="act"
			/>,
		)
		expect(screen.queryByText("RimeforgePass")).not.toBeInTheDocument()
	})

	it("searches the RimeforgePass and RimeforgeFree lists in cloud mode, which the local Rimeforge catalog lacks", async () => {
		mocks.makeUnaryRequest.mockResolvedValueOnce({
			recommended: [{ id: "rimeforge-next", name: "Rimeforge Next", description: "", tags: [] }],
			free: [],
			rimeforgePass: [{ id: "rimeforge-pass/glm-5.3", name: "GLM 5.3", description: "", tags: [] }],
			rimeforgeCloud: [
				{ id: "rimeforge-cloud/deepseek-v4.1-flash", name: "DeepSeek V4.1 Flash", description: "", tags: [] },
			],
		})
		const onChange = vi.fn()
		render(
			<RimeforgeModelPicker
				cloudSelection={{ modelId: "rimeforge-next", onChange, includeRimeforgePass: true }}
				currentMode="act"
			/>,
		)
		await screen.findByText("Rimeforge Next")

		// The search field is a toolkit web component with no value setter in jsdom;
		// give it a writable one before firing input.
		const search = screen.getByRole("combobox") as HTMLInputElement
		fireEvent.focus(search)
		let typed = ""
		Object.defineProperty(search, "value", {
			configurable: true,
			get: () => typed,
			set: (value: string) => {
				typed = value
			},
		})
		fireEvent.input(search, { target: { value: "deepseek" } })

		const option = await screen.findByRole("option")
		expect(option).toHaveTextContent("rimeforge-cloud/deepseek-v4.1-flash")
		fireEvent.click(option)
		expect(onChange).toHaveBeenCalledWith("rimeforge-cloud/deepseek-v4.1-flash")
	})

	it("renders RPC-provided display names on featured cards, falling back to ids", async () => {
		// Names arrive display-ready: the extension host resolves them against
		// the model catalog in fetchRimeforgeRecommendedModels.
		mocks.makeUnaryRequest.mockResolvedValueOnce({
			recommended: [{ id: "anthropic/claude-opus-5", name: "Claude Opus 5", description: "Frontier model", tags: ["NEW"] }],
			free: [
				{ id: "deepseek/deepseek-v4-flash", name: "DeepSeek V4 Flash", description: "Fast and efficient", tags: [] },
				{ id: "unknown/mystery-model", name: "", description: "No display name", tags: [] },
			],
		})

		render(<RimeforgeModelPicker currentMode="act" />)

		expect(await screen.findByText("Claude Opus 5")).toBeInTheDocument()

		fireEvent.click(screen.getByText("Free"))

		expect(await screen.findByText("DeepSeek V4 Flash")).toBeInTheDocument()
		// A missing display name degrades to the raw id
		expect(screen.getByText("unknown/mystery-model")).toBeInTheDocument()
	})

	it("hydrates the selected Rimeforge model from provider config when legacy settings are empty", () => {
		vi.mocked(useExtensionState).mockReturnValue({
			apiConfiguration: {},
			favoritedModelIds: [],
			planActSeparateModelsSetting: true,
		} as ReturnType<typeof useExtensionState>)
		vi.mocked(useProviderConfig).mockReturnValue({
			config: {
				providerId: "rimeforge",
				actSelection: {
					providerId: "rimeforge",
					modelId: "rimeforge-next",
					modelInfo: toProtobufModelInfo({
						name: "Rimeforge Next",
						supportsPromptCache: true,
						contextWindow: 128_000,
					}),
				},
			},
			write: mocks.writeProviderConfig,
			commitSelection: mocks.commitSelection,
		})

		render(<RimeforgeModelPicker currentMode="act" />)

		expect(screen.getByRole("combobox")).toHaveValue("rimeforge-next")
	})

	it("uses live catalog reasoning support when the saved Rimeforge model snapshot is stale", () => {
		vi.mocked(useExtensionState).mockReturnValue({
			apiConfiguration: {
				actModeRimeforgeModelId: "glm-5.2",
				actModeRimeforgeModelInfo: {
					name: "GLM 5.2",
					supportsPromptCache: true,
				},
			},
			favoritedModelIds: [],
			planActSeparateModelsSetting: true,
		} as ReturnType<typeof useExtensionState>)
		vi.mocked(useProviderModels).mockReturnValue({
			models: {
				"glm-5.2": {
					name: "GLM 5.2",
					supportsPromptCache: true,
					contextWindow: 1_048_576,
					supportsReasoning: true,
				},
			},
			defaultModelId: "glm-5.2",
			isLoading: false,
			isStale: false,
			error: undefined,
			refresh: vi.fn(),
			fingerprint: "fingerprint",
		})
		vi.mocked(useProviderConfig).mockReturnValue({
			config: {
				providerId: "rimeforge",
				actSelection: {
					providerId: "rimeforge",
					modelId: "glm-5.2",
					modelInfo: toProtobufModelInfo({
						name: "GLM 5.2",
						supportsPromptCache: true,
					}),
				},
			},
			write: mocks.writeProviderConfig,
			commitSelection: mocks.commitSelection,
		})
		vi.mocked(useDynamicProviderSelection).mockReturnValue({
			selectedModelId: "glm-5.2",
			selectedModelInfo: { name: "GLM 5.2", supportsPromptCache: true },
			hideUsageCost: false,
		})

		render(<RimeforgeModelPicker currentMode="act" />)

		expect(screen.getByText("Reasoning Effort")).toBeInTheDocument()
	})
})
