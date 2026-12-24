import { openAiModelInfoSafeDefaults } from "@shared/api"
import { EmptyRequest, StringRequest } from "@shared/proto/rimeforge/common"
import { type RimeforgeRecommendedModel, RimeforgeRecommendedModelsResponse } from "@shared/proto/rimeforge/models"
import { fromProtobufModelInfo } from "@shared/proto-conversions/models/typeConversion"
import { RIMEFORGE_RECOMMENDED_MODELS_FALLBACK } from "@shared/rimeforge/recommended-models"
import type { Mode } from "@shared/storage/types"
import { isClaudeOpusAdaptiveThinkingModel } from "@shared/utils/reasoning-support"
import { VSCodeTextField } from "@vscode/webview-ui-toolkit/react"
import Fuse from "fuse.js"
import type React from "react"
import { type KeyboardEvent, useCallback, useEffect, useMemo, useRef, useState } from "react"
import styled from "styled-components"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { useDynamicProviderSelection } from "@/hooks/useDynamicProviderSelection"
import { useProviderConfig } from "@/hooks/useProviderConfig"
import { useProviderModels } from "@/hooks/useProviderModels"
import { ModelsServiceClient, StateServiceClient } from "@/services/grpc-client"
import { highlight } from "../history/HistoryView"
import { ModelInfoView } from "./common/ModelInfoView"
import FeaturedModelCard from "./FeaturedModelCard"
import ReasoningEffortSelector from "./ReasoningEffortSelector"
import { filterOpenRouterModelIds, getModeSpecificFields } from "./utils/providerUtils"
import { reasoningEffortPatch } from "./utils/reasoningEffort"
import { useApiConfigurationHandlers } from "./utils/useApiConfigurationHandlers"

// Star icon for favorites
const StarIcon = ({ isFavorite, onClick }: { isFavorite: boolean; onClick: (e: React.MouseEvent) => void }) => {
	return (
		<button
			onClick={onClick}
			style={{
				background: "none",
				border: "none",
				padding: 0,
				cursor: "pointer",
				color: isFavorite ? "var(--vscode-terminal-ansiBlue)" : "var(--vscode-descriptionForeground)",
				marginLeft: "8px",
				fontSize: "16px",
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				userSelect: "none",
				WebkitUserSelect: "none",
			}}
			type="button">
			{isFavorite ? "★" : "☆"}
		</button>
	)
}

interface RimeforgeModelPickerProps {
	isPopup?: boolean
	currentMode: Mode
	showProviderRouting?: boolean
	initialTab?: "recommended" | "free"
	/**
	 * Picks the model new cloud tasks run on instead of the Plan/Act model, from
	 * the cloud catalogs: Usage-Billing, RimeforgePass (personal accounts only) and RimeforgeFree.
	 */
	cloudSelection?: {
		modelId: string
		onChange: (modelId: string) => void
		includeRimeforgePass: boolean
		/** Shown above the RimeforgePass models, e.g. a subscribe prompt. */
		rimeforgePassNotice?: React.ReactNode
	}
}

interface FeaturedModelCardEntry {
	id: string
	name?: string
	description: string
	label: string
}

type FeaturedTabId = "recommended" | "free" | "rimeforgePass" | "rimeforgeCloud"

const RIMEFORGE_RECOMMENDED_MODELS_RETRY_DELAY_MS = 5000

function normalizeModelId(modelId: string): string {
	return modelId.trim().toLowerCase()
}

function toFeaturedModelCardEntry(
	model: Pick<RimeforgeRecommendedModel, "id" | "name" | "description" | "tags">,
	fallbackLabel: string,
	fallbackDescription = fallbackLabel === "FREE" ? "Free model" : "Recommended model",
): FeaturedModelCardEntry | null {
	if (!model.id) {
		return null
	}

	const firstTag = model.tags?.[0]
	const normalizedLabel = typeof firstTag === "string" && firstTag.length > 0 ? firstTag.toUpperCase() : undefined

	return {
		id: model.id,
		name: model.name,
		description: model.description || fallbackDescription,
		label: normalizedLabel || fallbackLabel,
	}
}

const RECOMMENDED_MODELS_FALLBACK: FeaturedModelCardEntry[] = RIMEFORGE_RECOMMENDED_MODELS_FALLBACK.recommended
	.map((model) => toFeaturedModelCardEntry(model, "RECOMMENDED"))
	.filter((model): model is FeaturedModelCardEntry => model !== null)

const FREE_MODELS_FALLBACK: FeaturedModelCardEntry[] = RIMEFORGE_RECOMMENDED_MODELS_FALLBACK.free
	.map((model) => toFeaturedModelCardEntry(model, "FREE"))
	.filter((model): model is FeaturedModelCardEntry => model !== null)

const RimeforgeModelPicker: React.FC<RimeforgeModelPickerProps> = ({
	isPopup,
	currentMode,
	showProviderRouting,
	initialTab,
	cloudSelection,
}) => {
	const { handleModeFieldsChange, handleFieldChange } = useApiConfigurationHandlers()
	const { apiConfiguration, favoritedModelIds } = useExtensionState()
	const { models: catalogRimeforgeModels, defaultModelId: rimeforgeDefaultModelId } = useProviderModels("rimeforge")
	const { config, write: writeProviderConfig, commitSelection, reasoningEffort } = useProviderConfig("rimeforge")
	const modeFields = getModeSpecificFields(apiConfiguration, currentMode)
	const effectiveRimeforgeModels = catalogRimeforgeModels
	const committedSelection = currentMode === "plan" ? config?.planSelection : config?.actSelection
	const committedModelInfo = committedSelection?.modelInfo ? fromProtobufModelInfo(committedSelection.modelInfo) : undefined
	const currentRimeforgeModelId = cloudSelection
		? cloudSelection.modelId
		: committedSelection?.modelId ||
			modeFields.rimeforgeModelId ||
			rimeforgeDefaultModelId ||
			Object.keys(effectiveRimeforgeModels ?? {})[0] ||
			""
	const [searchTerm, setSearchTerm] = useState(currentRimeforgeModelId)
	const searchTermEditedByUserRef = useRef(false)
	const [isDropdownVisible, setIsDropdownVisible] = useState(false)
	const [selectedIndex, setSelectedIndex] = useState(-1)
	const [rimeforgeRecommendedModels, setRimeforgeRecommendedModels] = useState<FeaturedModelCardEntry[]>([])
	const [rimeforgeFreeModels, setRimeforgeFreeModels] = useState<FeaturedModelCardEntry[]>([])
	const [rimeforgePassModels, setRimeforgePassModels] = useState<FeaturedModelCardEntry[]>([])
	const [rimeforgeCloudModels, setRimeforgeCloudModels] = useState<FeaturedModelCardEntry[]>([])
	const freeRimeforgeModelIds = useMemo(() => {
		const freeModelIds =
			rimeforgeFreeModels.length > 0
				? rimeforgeFreeModels.map((model) => model.id)
				: FREE_MODELS_FALLBACK.map((model) => model.id)
		return [...new Set(freeModelIds)]
	}, [rimeforgeFreeModels])
	const freeRimeforgeModelIdSet = useMemo(
		() => new Set(freeRimeforgeModelIds.map((modelId) => normalizeModelId(modelId))),
		[freeRimeforgeModelIds],
	)
	const [activeTab, setActiveTab] = useState<FeaturedTabId>(initialTab ?? "recommended")
	const recommendedModels = useMemo(
		() => (rimeforgeRecommendedModels.length > 0 ? rimeforgeRecommendedModels : RECOMMENDED_MODELS_FALLBACK),
		[rimeforgeRecommendedModels],
	)
	const freeModels = useMemo(
		() => (rimeforgeFreeModels.length > 0 ? rimeforgeFreeModels : FREE_MODELS_FALLBACK),
		[rimeforgeFreeModels],
	)
	const isCloud = cloudSelection !== undefined
	const includeRimeforgePass = cloudSelection?.includeRimeforgePass ?? false
	const featuredTabs = useMemo<{ id: FeaturedTabId; label: string; models: FeaturedModelCardEntry[] }[]>(
		() =>
			isCloud
				? [
						{ id: "recommended", label: "Usage-Billing", models: recommendedModels },
						...(includeRimeforgePass
							? [{ id: "rimeforgePass" as const, label: "RimeforgePass", models: rimeforgePassModels }]
							: []),
						{ id: "rimeforgeCloud", label: "RimeforgeFree", models: rimeforgeCloudModels },
					]
				: [
						{ id: "recommended", label: "Recommended", models: recommendedModels },
						{ id: "free", label: "Free", models: freeModels },
					],
		[isCloud, includeRimeforgePass, recommendedModels, freeModels, rimeforgePassModels, rimeforgeCloudModels],
	)
	const visibleTab = featuredTabs.find((tab) => tab.id === activeTab) ?? featuredTabs[0]
	const hasSuccessfulRimeforgeRecommendedModelsFetchRef = useRef(false)
	const isFetchingRimeforgeRecommendedModelsRef = useRef(false)
	const rimeforgeRecommendedModelsRetryTimeoutRef = useRef<number | null>(null)

	const refreshRimeforgeRecommendedModels = useCallback(async (): Promise<boolean> => {
		try {
			const response = await ModelsServiceClient.makeUnaryRequest(
				"refreshRimeforgeRecommendedModelsRpc",
				EmptyRequest.create({}),
				EmptyRequest.toJSON,
				RimeforgeRecommendedModelsResponse.fromJSON,
			)
			const recommended = (response.recommended ?? [])
				.map((model) => toFeaturedModelCardEntry(model, "RECOMMENDED"))
				.filter((model): model is FeaturedModelCardEntry => model !== null)
			const free = (response.free ?? [])
				.map((model) => toFeaturedModelCardEntry(model, "FREE"))
				.filter((model): model is FeaturedModelCardEntry => model !== null)
			setRimeforgeRecommendedModels(recommended)
			setRimeforgeFreeModels(free)
			setRimeforgePassModels(
				(response.rimeforgePass ?? [])
					.map((model) => toFeaturedModelCardEntry(model, "", "Included with RimeforgePass"))
					.filter((model): model is FeaturedModelCardEntry => model !== null),
			)
			setRimeforgeCloudModels(
				(response.rimeforgeCloud ?? [])
					.map((model) => toFeaturedModelCardEntry(model, "FREE", "Free in the cloud with limited usage"))
					.filter((model): model is FeaturedModelCardEntry => model !== null),
			)
			return true
		} catch (error) {
			console.error("Failed to refresh Rimeforge recommended models:", error)
			return false
		}
	}, [])

	const clearRimeforgeRecommendedModelsRetryTimeout = useCallback(() => {
		if (rimeforgeRecommendedModelsRetryTimeoutRef.current !== null) {
			window.clearTimeout(rimeforgeRecommendedModelsRetryTimeoutRef.current)
			rimeforgeRecommendedModelsRetryTimeoutRef.current = null
		}
	}, [])

	const fetchRimeforgeRecommendedModels = useCallback(async () => {
		if (hasSuccessfulRimeforgeRecommendedModelsFetchRef.current || isFetchingRimeforgeRecommendedModelsRef.current) {
			return
		}
		isFetchingRimeforgeRecommendedModelsRef.current = true
		const succeeded = await refreshRimeforgeRecommendedModels()
		isFetchingRimeforgeRecommendedModelsRef.current = false

		if (succeeded) {
			hasSuccessfulRimeforgeRecommendedModelsFetchRef.current = true
			clearRimeforgeRecommendedModelsRetryTimeout()
			return
		}

		if (rimeforgeRecommendedModelsRetryTimeoutRef.current === null) {
			rimeforgeRecommendedModelsRetryTimeoutRef.current = window.setTimeout(() => {
				rimeforgeRecommendedModelsRetryTimeoutRef.current = null
				void fetchRimeforgeRecommendedModels()
			}, RIMEFORGE_RECOMMENDED_MODELS_RETRY_DELAY_MS)
		}
	}, [clearRimeforgeRecommendedModelsRetryTimeout, refreshRimeforgeRecommendedModels])

	useEffect(() => {
		return () => {
			clearRimeforgeRecommendedModelsRetryTimeout()
		}
	}, [clearRimeforgeRecommendedModelsRetryTimeout])

	useEffect(() => {
		if (initialTab) {
			setActiveTab(initialTab)
		}
	}, [initialTab])

	useEffect(() => {
		if (initialTab) {
			return
		}
		const current = normalizeModelId(currentRimeforgeModelId)
		const owner = featuredTabs.find((tab) => tab.models.some((model) => normalizeModelId(model.id) === current))
		setActiveTab(owner?.id ?? featuredTabs[0].id)
	}, [currentRimeforgeModelId, featuredTabs, initialTab])
	const dropdownRef = useRef<HTMLDivElement>(null)
	const itemRefs = useRef<(HTMLDivElement | null)[]>([])
	const dropdownListRef = useRef<HTMLDivElement>(null)

	const handleModelChange = (newModelId: string) => {
		searchTermEditedByUserRef.current = false
		setSearchTerm(newModelId)

		if (cloudSelection) {
			cloudSelection.onChange(newModelId)
			return
		}

		const modelInfo = effectiveRimeforgeModels?.[newModelId] ?? {
			...openAiModelInfoSafeDefaults,
			name: newModelId,
		}

		void commitSelection(currentMode, {
			providerId: "rimeforge",
			modelId: newModelId,
		}).catch((err) => console.error("Failed to commit Rimeforge model selection:", err))

		void handleModeFieldsChange(
			{
				rimeforgeModelId: {
					plan: "planModeRimeforgeModelId",
					act: "actModeRimeforgeModelId",
				},
				rimeforgeModelInfo: {
					plan: "planModeRimeforgeModelInfo",
					act: "actModeRimeforgeModelInfo",
				},
			},
			{
				rimeforgeModelId: newModelId,
				rimeforgeModelInfo: modelInfo,
			},
			currentMode,
		)
	}

	const baseSelection = useDynamicProviderSelection("rimeforge", apiConfiguration, currentMode)
	const { selectedModelId, selectedModelInfo } = useMemo(() => {
		const selected = {
			selectedProvider: "rimeforge" as const,
			selectedModelId: baseSelection.selectedModelId,
			selectedModelInfo: baseSelection.selectedModelInfo,
		}
		const selectedWithCatalogDefault = currentRimeforgeModelId
			? {
					...selected,
					selectedModelId: currentRimeforgeModelId,
					selectedModelInfo: (() => {
						const persistedModelInfo = isCloud
							? openAiModelInfoSafeDefaults
							: committedModelInfo || modeFields.rimeforgeModelInfo || selected.selectedModelInfo
						const liveModelInfo = effectiveRimeforgeModels?.[currentRimeforgeModelId]
						// Persisted Rimeforge model info is a snapshot from selection time. When the
						// model is still in the catalog, refresh metadata/capability flags from
						// the live catalog so UI controls reflect current model support.
						return liveModelInfo ? { ...persistedModelInfo, ...liveModelInfo } : persistedModelInfo
					})(),
				}
			: selected
		if (freeRimeforgeModelIdSet.has(normalizeModelId(selectedWithCatalogDefault.selectedModelId))) {
			return {
				...selectedWithCatalogDefault,
				selectedModelInfo: {
					...selectedWithCatalogDefault.selectedModelInfo,
					inputPrice: 0,
					outputPrice: 0,
					cacheReadsPrice: 0,
					cacheWritesPrice: 0,
				},
			}
		}
		return selectedWithCatalogDefault
	}, [
		baseSelection.selectedModelId,
		baseSelection.selectedModelInfo,
		committedModelInfo,
		currentRimeforgeModelId,
		effectiveRimeforgeModels,
		freeRimeforgeModelIdSet,
		modeFields.rimeforgeModelInfo,
		isCloud,
	])

	useEffect(() => {
		void fetchRimeforgeRecommendedModels()
	}, [fetchRimeforgeRecommendedModels])

	// Sync external changes when the modelId changes
	useEffect(() => {
		searchTermEditedByUserRef.current = false
		setSearchTerm(currentRimeforgeModelId)
	}, [currentRimeforgeModelId])

	useEffect(() => {
		const handleClickOutside = (event: MouseEvent) => {
			if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
				setIsDropdownVisible(false)
			}
		}

		document.addEventListener("mousedown", handleClickOutside)
		return () => {
			document.removeEventListener("mousedown", handleClickOutside)
		}
	}, [])

	const catalogModelIds = useMemo(() => {
		const unfilteredModelIds = Object.keys(effectiveRimeforgeModels ?? {}).sort((a, b) => a.localeCompare(b))
		return filterOpenRouterModelIds(unfilteredModelIds, "rimeforge", freeRimeforgeModelIds)
	}, [effectiveRimeforgeModels, freeRimeforgeModelIds])

	// The local Rimeforge catalog has no RimeforgePass or RimeforgeFree ids; the cloud offers
	// those through the featured lists, so search covers them too. Model info
	// still comes from the catalog alone (catalogModelIds), as the lists carry none.
	const modelIds = useMemo(() => {
		if (!isCloud) {
			return catalogModelIds
		}
		const featuredIds = featuredTabs.flatMap((tab) => tab.models.map((model) => model.id))
		return [...new Set([...catalogModelIds, ...featuredIds])].sort((a, b) => a.localeCompare(b))
	}, [catalogModelIds, isCloud, featuredTabs])

	const searchableItems = useMemo(() => {
		return modelIds.map((id) => ({
			id,
			html: id,
		}))
	}, [modelIds])

	const fuse = useMemo(() => {
		return new Fuse(searchableItems, {
			keys: ["html"], // highlight function will update this
			threshold: 0.6,
			shouldSort: true,
			isCaseSensitive: false,
			ignoreLocation: false,
			includeMatches: true,
			minMatchCharLength: 1,
		})
	}, [searchableItems])

	const modelSearchResults = useMemo(() => {
		// First, get all favorited models
		const favoritedModels = searchableItems.filter((item) => favoritedModelIds.includes(item.id))

		// Then get search results for non-favorited models
		const searchResults = searchTerm
			? highlight(fuse.search(searchTerm), "model-item-highlight").filter((item) => !favoritedModelIds.includes(item.id))
			: searchableItems.filter((item) => !favoritedModelIds.includes(item.id))

		// Combine favorited models with search results
		return [...favoritedModels, ...searchResults]
	}, [searchableItems, searchTerm, fuse, favoritedModelIds])

	const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		if (!isDropdownVisible) {
			return
		}

		switch (event.key) {
			case "ArrowDown":
				event.preventDefault()
				setSelectedIndex((prev) => (prev < modelSearchResults.length - 1 ? prev + 1 : prev))
				break
			case "ArrowUp":
				event.preventDefault()
				setSelectedIndex((prev) => (prev > 0 ? prev - 1 : prev))
				break
			case "Enter":
				event.preventDefault()
				if (selectedIndex >= 0 && selectedIndex < modelSearchResults.length) {
					handleModelChange(modelSearchResults[selectedIndex].id)
					setIsDropdownVisible(false)
				} else {
					handleModelChange(searchTerm)
					setIsDropdownVisible(false)
				}
				break
			case "Escape":
				setIsDropdownVisible(false)
				setSelectedIndex(-1)
				break
		}
	}

	const hasInfo = useMemo(() => {
		try {
			return catalogModelIds.some((id) => id.toLowerCase() === searchTerm.toLowerCase())
		} catch {
			return false
		}
	}, [catalogModelIds, searchTerm])

	// biome-ignore lint/correctness/useExhaustiveDependencies: reset dropdown navigation whenever the search text changes
	useEffect(() => {
		setSelectedIndex(-1)
		if (dropdownListRef.current) {
			dropdownListRef.current.scrollTop = 0
		}
	}, [searchTerm])

	useEffect(() => {
		if (selectedIndex >= 0 && itemRefs.current[selectedIndex]) {
			itemRefs.current[selectedIndex]?.scrollIntoView({
				block: "nearest",
				behavior: "smooth",
			})
		}
	}, [selectedIndex])

	const showAdaptiveThinkingEffort = useMemo(() => isClaudeOpusAdaptiveThinkingModel(selectedModelId), [selectedModelId])
	// Show reasoning effort selector for all models that support reasoning,
	// using the SDK catalog's supportsReasoning capability flag.
	const showReasoningEffort = useMemo(
		() => showAdaptiveThinkingEffort || selectedModelInfo?.supportsReasoning === true,
		[showAdaptiveThinkingEffort, selectedModelInfo?.supportsReasoning],
	)

	return (
		<div style={{ width: "100%", paddingBottom: 2 }}>
			<style>
				{`
				.model-item-highlight {
					background-color: var(--vscode-editor-findMatchHighlightBackground);
					color: inherit;
				}
				`}
			</style>
			<div style={{ display: "flex", flexDirection: "column" }}>
				<label htmlFor="model-search">
					<span style={{ fontWeight: 500 }}>Model</span>
				</label>

				{/* Tabs */}
				<TabsContainer style={{ marginTop: 4 }}>
					{featuredTabs.map((tab) => (
						<Tab active={visibleTab.id === tab.id} key={tab.id} onClick={() => setActiveTab(tab.id)}>
							{tab.label}
						</Tab>
					))}
				</TabsContainer>

				{/* Model Cards */}
				<div style={{ marginBottom: "6px" }}>
					{visibleTab.id === "rimeforgePass" && cloudSelection?.rimeforgePassNotice}
					{visibleTab.models.map((model) => (
						<FeaturedModelCard
							description={model.description}
							displayName={model.name || model.id}
							isSelected={selectedModelId === model.id}
							key={model.id}
							label={model.label}
							onClick={() => {
								handleModelChange(model.id)
								setIsDropdownVisible(false)
							}}
						/>
					))}
				</div>

				<DropdownWrapper ref={dropdownRef}>
					<VSCodeTextField
						id="model-search"
						key={currentRimeforgeModelId}
						onBlur={() => {
							if (searchTermEditedByUserRef.current && searchTerm !== selectedModelId) {
								handleModelChange(searchTerm)
							}
						}}
						onFocus={() => setIsDropdownVisible(true)}
						onInput={(e) => {
							searchTermEditedByUserRef.current = true
							setSearchTerm((e.target as HTMLInputElement)?.value.toLowerCase() || "")
							setIsDropdownVisible(true)
						}}
						onKeyDown={handleKeyDown}
						placeholder="Search and select a model..."
						role="combobox"
						style={{
							width: "100%",
							zIndex: RIMEFORGE_MODEL_PICKER_Z_INDEX,
							position: "relative",
						}}
						value={searchTerm}>
						{searchTerm && (
							<button
								aria-label="Clear search"
								className="input-icon-button codicon codicon-close"
								onClick={() => {
									setSearchTerm("")
									setIsDropdownVisible(true)
								}}
								slot="end"
								style={{
									background: "none",
									border: "none",
									padding: 0,
									display: "flex",
									justifyContent: "center",
									alignItems: "center",
									height: "100%",
								}}
								type="button"
							/>
						)}
					</VSCodeTextField>
					{isDropdownVisible && (
						<DropdownList ref={dropdownListRef} role="listbox">
							{modelSearchResults.map((item, index) => {
								const isFavorite = (favoritedModelIds || []).includes(item.id)
								return (
									<DropdownItem
										isSelected={index === selectedIndex}
										key={item.id}
										onClick={() => {
											handleModelChange(item.id)
											setIsDropdownVisible(false)
										}}
										onMouseEnter={() => setSelectedIndex(index)}
										ref={(el) => (itemRefs.current[index] = el)}
										role="option">
										<div
											style={{
												display: "flex",
												justifyContent: "space-between",
												alignItems: "center",
											}}>
											{/* biome-ignore lint/security/noDangerouslySetInnerHtml: highlight() returns sanitized model-id markup for matched search text */}
											<span dangerouslySetInnerHTML={{ __html: item.html }} />
											<StarIcon
												isFavorite={isFavorite}
												onClick={(e) => {
													e.stopPropagation()
													StateServiceClient.toggleFavoriteModel(
														StringRequest.create({ value: item.id }),
													).catch((error) => console.error("Failed to toggle favorite model:", error))
												}}
											/>
										</div>
									</DropdownItem>
								)
							})}
						</DropdownList>
					)}
				</DropdownWrapper>
			</div>

			{hasInfo ? (
				<>
					{showReasoningEffort && !isCloud && (
						<ReasoningEffortSelector
							allowedEfforts={
								showAdaptiveThinkingEffort ? (["none", "low", "medium", "high", "xhigh"] as const) : undefined
							}
							currentMode={currentMode}
							description={
								showAdaptiveThinkingEffort
									? "Use None to disable adaptive thinking. Higher effort increases response detail and token usage."
									: undefined
							}
							label={showAdaptiveThinkingEffort ? "Adaptive Thinking" : undefined}
							onEffortChange={(effort) => {
								writeProviderConfig(reasoningEffortPatch(effort))
							}}
							value={reasoningEffort}
						/>
					)}

					<ModelInfoView
						isPopup={isPopup}
						modelInfo={selectedModelInfo}
						onProviderSortingChange={(value) => handleFieldChange("openRouterProviderSorting", value)}
						providerSorting={apiConfiguration?.openRouterProviderSorting}
						selectedModelId={selectedModelId}
						showProviderRouting={showProviderRouting}
					/>
				</>
			) : isCloud ? null : (
				<p
					style={{
						fontSize: "12px",
						marginTop: 0,
						color: "var(--vscode-descriptionForeground)",
					}}>
					The extension automatically fetches the latest Rimeforge model list.
				</p>
			)}
		</div>
	)
}

export default RimeforgeModelPicker

const DropdownWrapper = styled.div`
	position: relative;
	width: 100%;
`

const RIMEFORGE_MODEL_PICKER_Z_INDEX = 1_000

const DropdownList = styled.div`
	position: absolute;
	top: calc(100% - 3px);
	left: 0;
	width: calc(100% - 2px);
	max-height: 200px;
	overflow-y: auto;
	background-color: var(--vscode-dropdown-background);
	border: 1px solid var(--vscode-list-activeSelectionBackground);
	z-index: ${RIMEFORGE_MODEL_PICKER_Z_INDEX - 1};
	border-bottom-left-radius: 3px;
	border-bottom-right-radius: 3px;
`

const DropdownItem = styled.div<{ isSelected: boolean }>`
	padding: 5px 10px;
	cursor: pointer;
	word-break: break-all;
	white-space: normal;

	background-color: ${({ isSelected }) => (isSelected ? "var(--vscode-list-activeSelectionBackground)" : "inherit")};
	color: ${({ isSelected }) => (isSelected ? "var(--vscode-list-activeSelectionForeground, inherit)" : "inherit")};

	&:hover {
		background-color: var(--vscode-list-activeSelectionBackground);
		color: var(--vscode-list-activeSelectionForeground, inherit);
	}
`

const TabsContainer = styled.div`
	display: flex;
	gap: 0;
	margin-bottom: 12px;
	border-bottom: 1px solid #333;
`

const Tab = styled.div<{ active: boolean }>`
	padding: 8px 16px;
	cursor: pointer;
	font-size: 12px;
	font-weight: 500;
	color: ${({ active }) => (active ? "var(--vscode-foreground)" : "var(--vscode-descriptionForeground)")};
	border-bottom: 2px solid ${({ active }) => (active ? "var(--vscode-textLink-foreground)" : "transparent")};
	transition: all 0.15s ease;

	&:hover {
		color: var(--vscode-foreground);
	}
`
