// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { FileServiceClient, ModelsServiceClient, StateServiceClient } from "@/services/grpc-client"
import ChatTextArea from "./ChatTextArea"

const mocks = vi.hoisted(() => ({
	supportsImages: true as boolean | undefined,
	selectedProvider: "anthropic",
	navigateToSettingsModelPicker: vi.fn(),
	cloudState: {} as Record<string, unknown>,
}))

vi.mock("@/context/ExtensionStateContext", () => ({
	useExtensionState: () => ({
		mode: "act",
		apiConfiguration: {},
		platform: "darwin",
		localWorkflowToggles: {},
		globalWorkflowToggles: {},
		remoteWorkflowToggles: {},
		remoteConfigSettings: undefined,
		navigateToSettingsModelPicker: mocks.navigateToSettingsModelPicker,
		mcpServers: [],
		autoApprovalSettings: {
			actions: { readFiles: true, editFiles: false, executeSafeCommands: false, useBrowser: true, useMcp: false },
		},
		...mocks.cloudState,
	}),
}))

vi.mock("@/context/PlatformContext", () => ({
	usePlatform: () => ({ togglePlanActKeys: "Meta+Shift+a" }),
}))

vi.mock("@/hooks/useNormalizedApiConfiguration", () => ({
	useNormalizedApiConfiguration: () => ({
		selectedProvider: mocks.selectedProvider,
		selectedModelId: "text-only-model",
		selectedModelInfo: { supportsImages: mocks.supportsImages },
	}),
}))

vi.mock("@/services/grpc-client", () => ({
	FileServiceClient: {
		searchCommits: vi.fn(async () => ({ commits: [] })),
		searchFiles: vi.fn(async () => ({ results: [] })),
		getRelativePaths: vi.fn(async () => ({ paths: [] })),
		attachDroppedFile: vi.fn(),
		openImage: vi.fn(async () => ({})),
		openFile: vi.fn(async () => ({})),
	},
	UiServiceClient: { manageYacfUpdates: vi.fn(async () => ({ value: JSON.stringify({ enabled: false, saved: false }) })) },
	ModelsServiceClient: {
		manageYacfProfiles: vi.fn(async () => ({ profiles: [], activeId: "" })),
		preparePrompt: vi.fn(async () => ({ text: "reviewed", projectQuery: "project", solutionQuery: "solution" })),
	},
	StateServiceClient: {
		togglePlanActModeProto: vi.fn(async () => ({})),
		updateAutoApprovalSettings: vi.fn(async () => ({})),
	},
}))

vi.mock("../rimeforge-rules/RimeforgeRulesToggleModal", () => ({ default: () => <div data-testid="rules-toggle" /> }))
vi.mock("./ServersToggleModal", () => ({ default: () => <div data-testid="mcp-toggle" /> }))

const PNG_DATA_URL = "data:image/png;base64,iVBORw0KGgo="

function renderTextArea(selectedImages: string[] = [], draft = "") {
	const onSend = vi.fn()
	const setInputValue = vi.fn()
	const setSelectedImages = vi.fn()
	const setSelectedFiles = vi.fn()
	const element = (value = draft) => (
		<ChatTextArea
			activeQuote={null}
			inputValue={value}
			onSelectFilesAndImages={vi.fn()}
			onSend={onSend}
			placeholderText="Type a message"
			selectedFiles={[]}
			selectedImages={selectedImages}
			sendingDisabled={false}
			setInputValue={setInputValue}
			setSelectedFiles={setSelectedFiles}
			setSelectedImages={setSelectedImages}
			shouldDisableFilesAndImages={false}
		/>
	)
	const view = render(element())
	return {
		rerender: (value = draft) => view.rerender(element(value)),
		textarea: screen.getByPlaceholderText("Type a message"),
		setSelectedImages,
		setSelectedFiles,
		onSend,
		setInputValue,
	}
}

function pasteImage(target: HTMLElement) {
	const file = new File(["png"], "screenshot.png", { type: "image/png" })
	return fireEvent.paste(target, {
		clipboardData: {
			items: [{ kind: "file", type: "image/png", getAsFile: () => file }],
			getData: () => "",
		},
	})
}

describe("ChatTextArea model label", () => {
	beforeEach(() => {
		mocks.cloudState = {}
		mocks.selectedProvider = "anthropic"
		mocks.navigateToSettingsModelPicker.mockReset()
	})

	it("opens Local Models when the model runs on Ollama or LM Studio", () => {
		mocks.selectedProvider = "lmstudio"
		renderTextArea()
		fireEvent.click(screen.getByTitle("Open Local Models"))
		expect(mocks.navigateToSettingsModelPicker).toHaveBeenCalledWith({ targetSection: "local-models" })
	})

	it("shows the local provider, model, and local-only controls for a local task", () => {
		const { textarea } = renderTextArea()
		expect(screen.getByTitle("Open API Settings")).toHaveTextContent("anthropic:text-only-model")
		expect(screen.getByTestId("context-button")).toBeInTheDocument()
		expect(screen.getByTestId("mcp-toggle")).not.toBeVisible()
		expect(screen.getByTestId("rules-toggle")).not.toBeVisible()
		expect(screen.queryByRole("checkbox", { name: "Auto-approve Read files" })).not.toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "More composer tools" }))
		expect(screen.getByTestId("mcp-toggle")).toBeVisible()
		expect(screen.getByTestId("rules-toggle")).toBeVisible()
		fireEvent.click(screen.getByRole("button", { name: "Auto-approve & task reference" }))
		expect(screen.getByRole("checkbox", { name: "Auto-approve Read files" })).toBeChecked()
		expect(screen.queryByRole("combobox", { name: "Reasoning effort" })).not.toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: /Reasoning effort:/ }))
		expect(screen.getByRole("combobox", { name: "Reasoning effort" })).toBeInTheDocument()
		expect(screen.getByText(/Type @ for context/)).toBeInTheDocument()
		fireEvent.change(textarea, { target: { value: "@", selectionStart: 1 } })
		expect(screen.getByText("Problems")).toBeInTheDocument()
	})

	it.each([
		["a new task targets Cloud", { cloudSessionsEnabled: true, cloudTaskTarget: { target: "cloud" } }],
		["a cloud task is shown", { currentCloudTask: { sessionId: "ses-1", status: "running" } }],
	])("shows the cloud model and hides local-only controls when %s", (_case, cloudState) => {
		mocks.cloudState = { ...cloudState, cloudModelId: "anthropic/claude-sonnet-4.5" }
		const { textarea } = renderTextArea()
		expect(screen.getByTitle("Open API Settings")).toHaveTextContent("rimeforge:anthropic/claude-sonnet-4.5")
		expect(screen.queryByTestId("mode-switch")).not.toBeInTheDocument()
		expect(screen.queryByTestId("context-button")).not.toBeInTheDocument()
		expect(screen.queryByTestId("mcp-toggle")).not.toBeInTheDocument()
		expect(screen.queryByTestId("rules-toggle")).not.toBeInTheDocument()
		expect(screen.getByTestId("files-button")).toBeInTheDocument()
		expect(screen.queryByText(/Type @ for context/)).not.toBeInTheDocument()
		fireEvent.change(textarea, { target: { value: "@", selectionStart: 1 } })
		expect(screen.queryByText("Problems")).not.toBeInTheDocument()
	})
})

describe("ChatTextArea image attachments vs. model capability", () => {
	beforeEach(() => {
		mocks.supportsImages = true
		mocks.cloudState = {}
		mocks.navigateToSettingsModelPicker.mockReset()
	})

	it("renders before optional cloud state has hydrated", () => {
		renderTextArea()

		expect(screen.getByPlaceholderText("Type a message")).toBeInTheDocument()
		expect(screen.getByTestId("mode-switch")).toBeInTheDocument()
	})

	it("still takes the image attach path on paste for a text-only model, without a refusal message", () => {
		mocks.supportsImages = false
		const { textarea } = renderTextArea()

		const notCanceled = pasteImage(textarea)

		expect(notCanceled).toBe(false) // preventDefault: the paste was handled as an image, not as text
		expect(screen.queryByText(/ignored/)).not.toBeInTheDocument()
	})

	it("badges attached images and offers a model switch when the model is text-only", () => {
		mocks.supportsImages = false
		renderTextArea([PNG_DATA_URL, PNG_DATA_URL])

		const notice = screen.getByTestId("images-unsupported-notice")
		expect(notice).toHaveTextContent("text-only-model doesn't support images, so the 2 attached images will be ignored.")
		expect(screen.getAllByTestId("image-unsupported-badge")).toHaveLength(2)

		// A native button, so keyboard users get Enter/Space activation without extra handlers.
		const chooseModel = screen.getByRole("button", { name: "Choose an image-capable model" })
		expect(chooseModel.tagName).toBe("BUTTON")
		fireEvent.click(chooseModel)
		expect(mocks.navigateToSettingsModelPicker).toHaveBeenCalledWith({ targetSection: "api-config" })
	})

	it("uses singular wording for one image", () => {
		mocks.supportsImages = false
		renderTextArea([PNG_DATA_URL])

		expect(screen.getByTestId("images-unsupported-notice")).toHaveTextContent("the attached image will be ignored")
		expect(screen.getByTestId("images-unsupported-notice")).toHaveTextContent("or remove it.")
	})

	it("shows nothing extra when the model supports images", () => {
		renderTextArea([PNG_DATA_URL])

		expect(screen.queryByTestId("images-unsupported-notice")).not.toBeInTheDocument()
		expect(screen.queryByTestId("image-unsupported-badge")).not.toBeInTheDocument()
	})

	it("fails open when the model's image support is unknown", () => {
		mocks.supportsImages = undefined
		renderTextArea([PNG_DATA_URL])

		expect(screen.queryByTestId("images-unsupported-notice")).not.toBeInTheDocument()
	})

	it("shows nothing for a text-only model while no images are attached", () => {
		mocks.supportsImages = false
		renderTextArea()

		expect(screen.queryByTestId("images-unsupported-notice")).not.toBeInTheDocument()
	})
})

describe("RimeForge drag and drop", () => {
	beforeEach(() => {
		mocks.cloudState = {}
		mocks.supportsImages = true
		vi.mocked(FileServiceClient.attachDroppedFile).mockReset()
	})

	it("attaches mixed document and image files instead of inserting dropped text", async () => {
		const { textarea, setSelectedFiles, setSelectedImages } = renderTextArea()
		vi.mocked(FileServiceClient.attachDroppedFile)
			.mockResolvedValueOnce({ file: "/attachments/report.PDF", image: "", error: "", directory: false })
			.mockResolvedValueOnce({ file: "", image: PNG_DATA_URL, error: "", directory: false })
		fireEvent.drop(textarea, {
			dataTransfer: {
				files: [new File(["pdf"], "report.PDF"), new File(["png"], "photo.png", { type: "image/png" })],
				getData: (kind: string) => (kind === "text" ? "ignored path text" : ""),
			},
		})
		await waitFor(() => expect(setSelectedFiles).toHaveBeenCalled())
		expect(setSelectedFiles.mock.calls[0][0]([])).toEqual(["/attachments/report.PDF"])
		expect(setSelectedImages.mock.calls[0][0]([])).toEqual([PNG_DATA_URL])
		expect(FileServiceClient.attachDroppedFile).toHaveBeenCalledWith(
			expect.objectContaining({ name: "report.PDF", base64: "cGRm" }),
		)
	})

	it("attaches files dragged from VS Code Explorer by URI", async () => {
		const { textarea, setSelectedFiles } = renderTextArea()
		vi.mocked(FileServiceClient.attachDroppedFile).mockResolvedValueOnce({
			file: "/workspace/data.csv",
			image: "",
			error: "",
			directory: false,
		})
		fireEvent.drop(textarea, {
			dataTransfer: {
				files: [],
				getData: (kind: string) => (kind === "resourceurls" ? JSON.stringify(["file:///workspace/data.csv"]) : ""),
			},
		})
		await waitFor(() => expect(setSelectedFiles).toHaveBeenCalled())
		expect(FileServiceClient.attachDroppedFile).toHaveBeenCalledWith(
			expect.objectContaining({ uri: "file:///workspace/data.csv" }),
		)
	})

	it("attaches Windows path-only Explorer drops", async () => {
		const { textarea, setSelectedFiles } = renderTextArea()
		vi.mocked(FileServiceClient.attachDroppedFile).mockResolvedValueOnce({
			file: "C:/work/report.csv",
			image: "",
			error: "",
			directory: false,
		})
		fireEvent.drop(textarea, {
			dataTransfer: { files: [], getData: (kind: string) => (kind === "text/plain" ? "C:\\work\\report.csv" : "") },
		})
		await waitFor(() => expect(setSelectedFiles).toHaveBeenCalled())
		expect(FileServiceClient.attachDroppedFile).toHaveBeenCalledWith(
			expect.objectContaining({ uri: "file:///C:/work/report.csv" }),
		)
	})
	it("imports Explorer codeeditors resource records", async () => {
		const { textarea, setSelectedFiles } = renderTextArea()
		vi.mocked(FileServiceClient.attachDroppedFile).mockResolvedValueOnce({
			file: "/work/a.csv",
			image: "",
			error: "",
			directory: false,
		})
		fireEvent.drop(textarea, {
			dataTransfer: {
				files: [],
				getData: (kind: string) =>
					kind === "codeeditors" ? JSON.stringify([{ resource: { scheme: "file", path: "/work/a.csv" } }]) : "",
			},
		})
		await waitFor(() => expect(setSelectedFiles).toHaveBeenCalled())
		expect(FileServiceClient.attachDroppedFile).toHaveBeenCalledWith(expect.objectContaining({ uri: "file:///work/a.csv" }))
	})
	it("imports native Explorer attachment events without a DOM drag", async () => {
		const { setSelectedFiles } = renderTextArea()
		vi.mocked(FileServiceClient.attachDroppedFile).mockResolvedValueOnce({
			file: "/work/a.csv",
			image: "",
			error: "",
			directory: false,
		})
		fireEvent(window, new MessageEvent("message", { data: { type: "rimeforge.attach-uris", uris: ["file:///work/a.csv"] } }))
		await waitFor(() => expect(setSelectedFiles).toHaveBeenCalled())
	})
	it("reports unsupported files without uploading them", async () => {
		const { textarea } = renderTextArea()
		fireEvent.drop(textarea, { dataTransfer: { files: [new File(["exe"], "program.exe")], getData: () => "" } })
		await waitFor(() => expect(screen.getByText(/Unsupported or oversized: program.exe/)).toBeInTheDocument())
		expect(FileServiceClient.attachDroppedFile).not.toHaveBeenCalled()
	})

	it("enforces the shared 20-attachment limit", async () => {
		const { textarea } = renderTextArea(Array.from({ length: 20 }, () => PNG_DATA_URL))
		fireEvent.drop(textarea, { dataTransfer: { files: [new File(["txt"], "note.txt")], getData: () => "" } })
		await waitFor(() => expect(screen.getByText(/20-file limit/)).toBeInTheDocument())
		expect(FileServiceClient.attachDroppedFile).not.toHaveBeenCalled()
	})
})

describe("RimeForge draft Markdown", () => {
	it("highlights a pasted fenced block without changing raw source", () => {
		const draft = "Explain:\n```ts\nconst a = 1\n```"
		const { textarea } = renderTextArea([], draft)
		expect(textarea).toHaveValue(draft)
		expect(screen.getByTestId("draft-highlight-layer").querySelector(".draft-markdown-code")).toHaveTextContent("const a = 1")
		fireEvent.click(screen.getByRole("button", { name: "More composer tools" }))
		fireEvent.click(screen.getByRole("button", { name: "Preview" }))
		expect(screen.getByRole("region", { name: "Formatted draft preview" }).querySelector("pre code")).toHaveTextContent(
			"const a = 1",
		)
	})
	it("does not send when Enter is pressed inside a fence", () => {
		const draft = "```\nhello\n```\nnormal"
		const { textarea, onSend } = renderTextArea([], draft)
		const field = textarea as HTMLTextAreaElement
		field.setSelectionRange(8, 8)
		fireEvent.keyDown(field, { key: "Enter" })
		expect(onSend).not.toHaveBeenCalled()
		field.setSelectionRange(draft.length, draft.length)
		fireEvent.keyDown(field, { key: "Enter" })
		expect(onSend).toHaveBeenCalledTimes(1)
	})
	it("wraps selected text using the Code block button", () => {
		const { textarea, setInputValue } = renderTextArea([], "hello")
		;(textarea as HTMLTextAreaElement).setSelectionRange(0, 5)
		fireEvent.click(screen.getByRole("button", { name: "More composer tools" }))
		fireEvent.click(screen.getByRole("button", { name: "Code block" }))
		expect(setInputValue).toHaveBeenCalledWith("```\nhello\n```\n")
	})
})

describe("RimeForge compact composer", () => {
	beforeEach(() => {
		mocks.cloudState = {}
		mocks.supportsImages = true
		vi.mocked(ModelsServiceClient.preparePrompt).mockClear()
		vi.mocked(StateServiceClient.updateAutoApprovalSettings).mockClear()
	})
	it("never duplicates toolbar controls across new, active and switched chats", async () => {
		const { rerender } = renderTextArea([], "test draft")
		for (const id of ["first", "second", "", "third", "", "first"]) {
			mocks.cloudState = id ? { currentTaskItem: { id } } : {}
			rerender("draft " + id)
			expect(screen.getAllByRole("button", { name: "Research" })).toHaveLength(1)
			expect(screen.getAllByRole("button", { name: "Acceptance criteria" })).toHaveLength(1)
			expect(screen.getAllByRole("button", { name: "Cross-chat memory" })).toHaveLength(1)
			expect(screen.getAllByRole("button", { name: "More composer tools" })).toHaveLength(1)
			expect(screen.queryByRole("button", { name: "Clarify" })).not.toBeInTheDocument()
			expect(screen.queryByRole("checkbox", { name: "Auto-approve Read files" })).not.toBeInTheDocument()
		}
		fireEvent.click(screen.getByRole("button", { name: "Research" }))
		await waitFor(() => expect(ModelsServiceClient.preparePrompt).toHaveBeenCalledTimes(1))
		expect(ModelsServiceClient.preparePrompt).toHaveBeenCalledWith(expect.objectContaining({ action: "plan" }))
	})
	it("runs clarification once from the overflow and keeps the results panel visible", async () => {
		renderTextArea([], "Clarify this")
		fireEvent.click(screen.getByRole("button", { name: "More composer tools" }))
		fireEvent.click(screen.getByRole("button", { name: "Clarify" }))
		await waitFor(() => expect(ModelsServiceClient.preparePrompt).toHaveBeenCalledTimes(1))
		expect(ModelsServiceClient.preparePrompt).toHaveBeenCalledWith(expect.objectContaining({ action: "clarify" }))
		expect(screen.getByRole("button", { name: "More composer tools" })).toHaveAttribute("aria-expanded", "false")
		expect(await screen.findByLabelText("Clarifications to append")).toBeInTheDocument()
	})
	it("opens labeled permissions and sends a real settings update", async () => {
		renderTextArea()
		fireEvent.click(screen.getByRole("button", { name: "More composer tools" }))
		fireEvent.click(screen.getByRole("button", { name: "Auto-approve & task reference" }))
		fireEvent.click(screen.getByRole("checkbox", { name: "Auto-approve Edit files" }))
		await waitFor(() =>
			expect(StateServiceClient.updateAutoApprovalSettings).toHaveBeenCalledWith(
				expect.objectContaining({ actions: expect.objectContaining({ editFiles: true }) }),
			),
		)
		fireEvent.click(screen.getByRole("button", { name: "More composer tools" }))
		expect(screen.queryByRole("checkbox", { name: "Auto-approve Edit files" })).not.toBeInTheDocument()
	})
})
