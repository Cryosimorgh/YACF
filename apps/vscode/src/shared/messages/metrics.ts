import { Mode } from "../storage/types"

export interface RimeforgeMessageModelInfo {
	modelId: string
	providerId: string
	mode: Mode
}

interface RimeforgeTokensInfo {
	prompt: number // Total input tokens (includes cached + non-cached)
	completion: number // Total output tokens
	cached: number // Subset of prompt_tokens that were cache hits
}

export interface RimeforgeMessageMetricsInfo {
	tokens?: RimeforgeTokensInfo
	cost?: number // Monetary cost for this turn
}
