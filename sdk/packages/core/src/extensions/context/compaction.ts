// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { estimateRequestInputTokens } from "@rimeforge/shared";
import { resolveConnectionProviderConfig } from "../../services/llms/handler-factory";
import {
	captureCompactionBudgetEmergency,
	captureCompactionExecuted,
	captureCompactionSkipped,
	recordCompactionCancelled,
	type TelemetryCompactionStrategy,
} from "../../services/telemetry/core-events";
import {
	createSessionCompactionState,
	projectSessionCompactionState,
	type SessionCompactionState,
} from "../../session/models/session-compaction";
import type {
	CoreCompactionConfig,
	CoreCompactionContext,
	CoreCompactionMode,
	CoreCompactionResult,
	CoreCompactionStrategy,
	CoreSessionConfig,
} from "../../types/config";
import type { ProviderConfig } from "../../types/provider-settings";
import { runAgenticCompaction } from "./agentic-compaction";
import { runBasicCompaction } from "./basic-compaction";
import {
	estimatePreflightBudget,
	reserveOutput,
	shouldRetryAutomaticCompaction,
	targetIncludingNewInput,
	usefulAutomaticCompaction,
} from "./yacf-compaction-policy";
import {
	COMPACTION_TRIGGER_RATIO,
	createTokenEstimator,
	DEFAULT_MAX_INPUT_TOKENS,
	DEFAULT_PRESERVE_RECENT_TOKENS,
	findLatestSummaryIndex,
	findLastTurnStartIndex,
	MAX_INPUT_UNDERESTIMATE_FACTOR,
	resolveEffectiveMaxInputTokens,
} from "./compaction-shared";

export interface ContextPipelinePrepareTurnInput {
	agentId: string;
	conversationId: string;
	parentAgentId: string | null;
	iteration: number;
	messages: CoreCompactionContext["messages"];
	apiMessages: CoreCompactionContext["messages"];
	/** Optional host-side projection. Canonical source messages remain untouched. */
	projectWorkingMessages?: (messages: CoreCompactionContext["messages"]) => CoreCompactionContext["messages"];
	abortSignal: AbortSignal;
	systemPrompt: string;
	tools: unknown[];
	model: CoreCompactionContext["model"];
	/**
	 * Set by the runtime when the provider rejected the previous request as
	 * exceeding the model's context window. Forces a compaction regardless of
	 * the token-estimate trigger (the estimate just proved wrong) and uses the
	 * deterministic basic strategy — recovery must not depend on another
	 * successful LLM request.
	 */
	overflowRecovery?: boolean;
	/**
	 * Actual provider-reported input tokens for the previous request this run,
	 * used as a floor on the char-based estimate so dense content still triggers
	 * compaction. See AgentPrepareTurnContext.previousRequestInputTokens.
	 */
	previousRequestInputTokens?: number;
	emitStatusNotice?: (
		message: string,
		metadata?: Record<string, unknown>,
	) => void;
}

export interface ContextPipelinePrepareTurnResult {
	messages: CoreCompactionContext["messages"];
	systemPrompt?: string;
}

export type ContextPipelinePrepareTurn = (
	context: ContextPipelinePrepareTurnInput,
) => Promise<ContextPipelinePrepareTurnResult | undefined>;

type EstimateMessageTokens = ReturnType<typeof createTokenEstimator>;

type BuiltinCompactionStrategyOptions = {
	context: CoreCompactionContext;
	providerConfig: ProviderConfig;
	compaction: CoreCompactionConfig | undefined;
	estimateMessageTokens: EstimateMessageTokens;
	logger: Pick<CoreSessionConfig, "logger">["logger"];
};

type BuiltinCompactionStrategyRunner = (
	options: BuiltinCompactionStrategyOptions,
) =>
	| Promise<CoreCompactionResult | undefined>
	| CoreCompactionResult
	| undefined;

export interface ContextCompactionPrepareTurnOptions {
	mode?: CoreCompactionMode;
	manualTargetRatio?: number;
	/** Overrides layered over `config.compaction`. */
	compaction?: Partial<CoreCompactionConfig>;
}

// YACF uses an absolute target rather than a ratio of the trigger.

function isCompactionCancellation(
	error: unknown,
	abortSignal: AbortSignal,
): boolean {
	if (abortSignal.aborted) {
		return true;
	}
	return (
		error instanceof Error &&
		(error.name === "AbortError" || error.name === "AgentRuntimeAbortError")
	);
}

function describeCompactionError(error: unknown): Record<string, unknown> {
	return error instanceof Error
		? { errorName: error.name, errorMessage: error.message }
		: { errorMessage: String(error) };
}

function safeJsonSize(value: unknown): number {
	try {
		return JSON.stringify(value).length;
	} catch {
		return String(value).length;
	}
}

function summarizeToolResults(messages: CoreCompactionContext["messages"]): {
	toolResultCount: number;
	toolResultSerializedChars: number;
	maxToolResultSerializedChars: number;
} {
	let toolResultCount = 0;
	let toolResultSerializedChars = 0;
	let maxToolResultSerializedChars = 0;
	for (const message of messages) {
		if (!Array.isArray(message.content)) {
			continue;
		}
		for (const block of message.content) {
			if (block.type !== "tool_result") {
				continue;
			}
			const size = safeJsonSize(block.content);
			toolResultCount += 1;
			toolResultSerializedChars += size;
			maxToolResultSerializedChars = Math.max(
				maxToolResultSerializedChars,
				size,
			);
		}
	}
	return {
		toolResultCount,
		toolResultSerializedChars,
		maxToolResultSerializedChars,
	};
}

const BUILTIN_COMPACTION_STRATEGIES = {
	basic: ({ context, estimateMessageTokens, logger }) =>
		runBasicCompaction({
			context,
			estimateMessageTokens,
			logger,
		}),
	agentic: ({
		context,
		providerConfig,
		compaction,
		estimateMessageTokens,
		logger,
	}) =>
		runAgenticCompaction({
			context,
			providerConfig,
			summarizer: compaction?.summarizer,
			preserveRecentTokens: Math.min(
				compaction?.preserveRecentTokens ?? DEFAULT_PRESERVE_RECENT_TOKENS,
				Math.floor(context.budget.messages.targetTokens * 0.5),
			),
			estimateMessageTokens,
			logger,
		}),
} satisfies Record<CoreCompactionStrategy, BuiltinCompactionStrategyRunner>;

function resolveManualMessageTargetTokens(input: {
	messageInputTokens: number;
	messageTriggerTokens: number;
	manualTargetRatio: number | undefined;
}): number {
	const ratio =
		typeof input.manualTargetRatio === "number" &&
		Number.isFinite(input.manualTargetRatio)
			? input.manualTargetRatio
			: 0.5;
	const targetRatio = Math.min(0.95, Math.max(0.05, ratio));
	return Math.max(
		1,
		Math.floor(
			Math.min(
				input.messageTriggerTokens,
				input.messageInputTokens * targetRatio,
			),
		),
	);
}

function translateRequestBudgetToMessages(
	requestTokens: number,
	overheadTokens: number,
): number {
	return Math.max(1, Math.floor(requestTokens - overheadTokens));
}

/**
 * Build the `prepareTurn` callback used by the agent runtime to compact the
 * transcript before each model request.
 *
 * Telemetry: emits `task.compaction_executed` on a successful compaction and
 * `task.compaction_skipped` when the configured strategy returns `undefined`.
 * Telemetry is keyed by `config.sessionId` (falling back to the per-turn
 * `conversationId`) and tagged with `provider` / `modelId`.
 *
 * Known gap: compactions performed via plugin `registerMessageBuilder()` or
 * via the `beforeModel` runtime hook bypass this wrapper entirely, so they
 * do not emit compaction telemetry. If we want coverage there too, the
 * plugin/hook pipelines must be instrumented separately.
 */
export function createContextCompactionPrepareTurn(
	config: Pick<
		CoreSessionConfig,
		| "providerConfig"
		| "providerId"
		| "modelId"
		| "apiKey"
		| "baseUrl"
		| "headers"
		| "compaction"
		| "logger"
		| "telemetry"
		| "sessionId"
		| "maxTokensPerTurn"
	>,
	options: ContextCompactionPrepareTurnOptions = {},
):
	| ((
			context: ContextPipelinePrepareTurnInput,
	  ) => Promise<ContextPipelinePrepareTurnResult | undefined>)
	| undefined {
	const userCompaction: CoreCompactionConfig = {
		...config.compaction,
		...options.compaction,
	};
	if (userCompaction.enabled !== true) {
		return undefined;
	}

	const estimateMessageTokens = createTokenEstimator();
	const strategy = userCompaction?.strategy ?? "agentic";
	const runBuiltinStrategy = BUILTIN_COMPACTION_STRATEGIES[strategy];
	const mode = options.mode ?? "auto";
	// Per prepareTurn pipeline: do not repeatedly pay to compact an unchanged transcript.
	const lastAutomaticAttempt = new Map<string, number>();
	const previousRequestEstimate = new Map<string, number>();
	const lastAgenticIteration = new Map<string, number>();
	const telemetryStrategy: TelemetryCompactionStrategy = userCompaction?.compact
		? "custom"
		: strategy;

	return async (context) => {
		const effectiveMode: CoreCompactionMode = context.overflowRecovery
			? "overflow_recovery"
			: mode;
		const apiMessageTokens = context.apiMessages.reduce(
			(total: number, message) => total + estimateMessageTokens(message),
			0,
		);
		const requestInputTokens = estimateRequestInputTokens({
			systemPrompt: context.systemPrompt,
			messages: context.apiMessages,
			tools: context.tools,
		});
		const messageInputTokens = context.messages.reduce(
			(total: number, message) => total + estimateMessageTokens(message),
			0,
		);
		const requestOverheadTokens = Math.max(
			0,
			requestInputTokens - apiMessageTokens,
		);
		const modelMaxInputTokens = resolveEffectiveMaxInputTokens({
			maxInputTokens: context.model.info?.maxInputTokens,
			contextWindow: context.model.info?.contextWindow,
		});
		// An unknown model limit is not evidence that the request is full.
		// Custom models can have any context window; using a guessed limit here
		// can trigger compaction even on a new session's system prompt/tools.
		// Manual compaction and provider-confirmed overflow recovery still need
		// a working budget, so only those modes use the default.
		if (effectiveMode === "auto" && modelMaxInputTokens === undefined) {
			return undefined;
		}
		const rawMaxInputTokens = reserveOutput(
			modelMaxInputTokens ?? DEFAULT_MAX_INPUT_TOKENS,
			context.model.info?.contextWindow,
			config.maxTokensPerTurn ?? config.providerConfig?.maxOutputTokens,
		);
		if (rawMaxInputTokens <= 0) {
			throw new Error("Configured output tokens leave no room for input. Reduce the maximum output tokens.");
		}
		// The char-based estimate under-counts dense content (disassembly, image
		// dumps, minified sources). When the provider's actual count for the
		// PREVIOUS request already exceeds our estimate for the (larger) current
		// transcript, the estimator is demonstrably under-counting, so scale the
		// whole budget down by that ratio. Scaling the budget rather than just the
		// trigger keeps every downstream number — trigger, target and the
		// projection's message costs — in the same estimate units while still
		// corresponding to the provider's real limit; raising only the trigger
		// would start a compaction that then retains too much and still overflows.
		//
		// Deliberately conservative: it never loosens the budget, engages only on
		// direct evidence of under-counting, and is capped so a tiny estimate
		// cannot collapse the budget.
		const actualPreviousInputTokens =
			typeof context.previousRequestInputTokens === "number" &&
			context.previousRequestInputTokens > 0
				? context.previousRequestInputTokens
				: 0;
		const { budget: maxInputTokens, factor: underestimateFactor } = estimatePreflightBudget(
			rawMaxInputTokens,
			requestInputTokens,
			previousRequestEstimate.get(context.conversationId),
			actualPreviousInputTokens,
			MAX_INPUT_UNDERESTIMATE_FACTOR,
		);
		const hardOverflow = requestInputTokens > maxInputTokens;
		// The newest typed request must survive compaction. Include it in the
		// target instead of treating 50% as an unconditional ceiling.
		const latestTurnIndex = findLastTurnStartIndex(context.messages);
		const latestPromptTokens = context.messages.length > 0
			? estimateMessageTokens(context.messages[latestTurnIndex])
			: 0;
		const minimumRequestTokens = requestOverheadTokens + latestPromptTokens;
		if (effectiveMode === "auto" && minimumRequestTokens > maxInputTokens) {
			throw new Error("The latest prompt and fixed tool/system overhead exceed the available input budget. Shorten the prompt, reduce output allocation, or use a larger context window.");
		}
		const requestTriggerTokens = maxInputTokens * COMPACTION_TRIGGER_RATIO;
		const messageTriggerTokens = translateRequestBudgetToMessages(
			requestTriggerTokens,
			requestOverheadTokens,
		);
		// Equivalent to comparing the provider's actual count against the unscaled
		// trigger, because the budget above already carries the ratio.
		const shouldCompact = requestInputTokens >= requestTriggerTokens;
		config.logger?.debug("Context compaction diagnostics", {
			mode: effectiveMode,
			strategy,
			iteration: context.iteration,
			providerId: config.providerId,
			modelId: config.modelId,
			requestInputTokens,
			apiMessageTokens,
			messageInputTokens,
			requestOverheadTokens,
			maxInputTokens,
			rawMaxInputTokens,
			actualPreviousInputTokens,
			underestimateFactor,
			requestTriggerTokens,
			messageTriggerTokens,
			thresholdRatio: COMPACTION_TRIGGER_RATIO,
			shouldCompact,
			messageCount: context.messages.length,
			apiMessageCount: context.apiMessages.length,
			apiMessagesJsonChars: safeJsonSize(context.apiMessages),
			...summarizeToolResults(context.apiMessages),
		});
		if (effectiveMode === "auto") {
			if (!shouldCompact) {
				lastAutomaticAttempt.delete(context.conversationId);
				previousRequestEstimate.set(context.conversationId, requestInputTokens);
				return undefined;
			}
			const previous = lastAutomaticAttempt.get(context.conversationId);
			if (!shouldRetryAutomaticCompaction(previous, messageInputTokens, maxInputTokens, hardOverflow)) {
				previousRequestEstimate.set(context.conversationId, requestInputTokens);
				return undefined;
			}
			lastAutomaticAttempt.set(context.conversationId, messageInputTokens);
		}
		let requestTargetTokens: number;
		let messageTargetTokens: number;
		if (effectiveMode === "auto") {
			requestTargetTokens = targetIncludingNewInput(maxInputTokens, requestTriggerTokens, minimumRequestTokens);
			messageTargetTokens = translateRequestBudgetToMessages(
				requestTargetTokens,
				requestOverheadTokens,
			);
		} else {
			messageTargetTokens = resolveManualMessageTargetTokens({
				messageInputTokens,
				messageTriggerTokens,
				manualTargetRatio: options.manualTargetRatio,
			});
			requestTargetTokens = requestOverheadTokens + messageTargetTokens;
		}

		const compactionContext = {
			agentId: context.agentId,
			conversationId: context.conversationId,
			parentAgentId: context.parentAgentId,
			iteration: context.iteration,
			messages: context.messages,
			model: context.model,
			mode: effectiveMode,
			abortSignal: context.abortSignal,
			budget: {
				request: {
					inputTokens: requestInputTokens,
					maxInputTokens,
					triggerTokens: requestTriggerTokens,
					targetTokens: requestTargetTokens,
					overheadTokens: requestOverheadTokens,
					thresholdRatio: COMPACTION_TRIGGER_RATIO,
					utilizationRatio:
						maxInputTokens > 0 ? requestInputTokens / maxInputTokens : 0,
				},
				messages: {
					inputTokens: messageInputTokens,
					triggerTokens: Math.max(messageTriggerTokens, messageTargetTokens),
					targetTokens: messageTargetTokens,
				},
			},
		};

		const statusReason =
			effectiveMode === "manual"
				? "manual_compaction"
				: effectiveMode === "overflow_recovery"
					? "overflow_recovery_compaction"
					: "auto_compaction";
		const noticePrefix =
			effectiveMode === "manual"
				? ""
				: effectiveMode === "overflow_recovery"
					? "overflow-recovery-"
					: "auto-";
		context.emitStatusNotice?.(`${noticePrefix}compacting`, {
			kind: statusReason,
			reason: statusReason,
			phase: "started",
			iteration: context.iteration,
			triggerTokens: requestTriggerTokens,
			targetTokens: requestTargetTokens,
			maxInputTokens,
			messageTargetTokens,
		});

		const beforeMessageCount = context.messages.length;
		const startedAt = Date.now();

		const builtinOptions = {
			context: compactionContext,
			// Resolved per turn from the live session config, with the same
			// precedence as the main request, so the summarizer never sends
			// credentials the host has since refreshed or replaced.
			providerConfig: {
				...resolveConnectionProviderConfig(config),
				abortSignal: context.abortSignal,
			},
			compaction: userCompaction,
			estimateMessageTokens,
			logger: config.logger,
		};
		let executedStrategy = telemetryStrategy;
		const priorAgentic = lastAgenticIteration.get(context.conversationId);
		const repeatedAgentic = Boolean(context.projectWorkingMessages) && effectiveMode === "auto" && strategy === "agentic" && priorAgentic !== undefined && context.iteration >= priorAgentic && context.iteration - priorAgentic <= 3;
		let result: CoreCompactionResult | undefined;
		const recordCancellation = () => {
			recordCompactionCancelled(config.telemetry, {
				mode: effectiveMode,
				strategy: executedStrategy,
			});
		};
		context.abortSignal.addEventListener("abort", recordCancellation, {
			once: true,
		});
		try {
			if (effectiveMode === "overflow_recovery") {
				// The provider already rejected the request, so recovery must end
				// deterministically: the agentic strategy's own summarizer call could
				// overflow the same window (its input budgeting trusts the same
				// estimator that just undercounted). A custom compactor gets first
				// shot — it sees mode "overflow_recovery" and owns its transcript
				// invariants — but its result is held to the same bar basic
				// compaction aims for: strictly smaller than the input (the runtime
				// refuses to retry with a request that is not smaller) AND within
				// the recovery token target. A marginal shrink would spend the
				// run's single retry on a request that still cannot fit. On throw,
				// derimeforge, or an insufficient result, basic compaction runs so
				// recovery never depends on another successful LLM request.
				if (userCompaction?.compact) {
					try {
						result = await userCompaction.compact(compactionContext);
					} catch (error) {
						if (isCompactionCancellation(error, context.abortSignal)) {
							throw error;
						}
						config.logger?.log(
							"Custom compaction failed during overflow recovery; falling back to basic compaction",
							{
								severity: "warn",
								...describeCompactionError(error),
							},
						);
						result = undefined;
					}
					if (result?.messages) {
						const customMessageTokens = result.messages.reduce(
							(total: number, message) =>
								total + estimateMessageTokens(message),
							0,
						);
						// The full acceptance bar, covering every degenerate size: a
						// non-empty transcript (an empty one erases the request being
						// retried), strictly smaller than the input (the runtime
						// refuses a retry that is not smaller), and within the
						// recovery token target (a marginal shrink spends the run's
						// single retry on a request that still cannot fit). Both size
						// comparisons use the token estimator rather than serialized
						// length so they are expressed in the same unit as the target.
						const acceptable =
							result.messages.length > 0 &&
							customMessageTokens < messageInputTokens &&
							customMessageTokens <= messageTargetTokens;
						if (!acceptable) {
							config.logger?.log(
								"Custom compaction did not produce an acceptable overflow-recovery transcript; falling back to basic compaction",
								{
									severity: "warn",
									customMessageCount: result.messages.length,
									customMessageTokens,
									messageTargetTokens,
								},
							);
							result = undefined;
						}
					}
				}
				if (!result?.messages) {
					executedStrategy = "basic";
					result = await BUILTIN_COMPACTION_STRATEGIES.basic(builtinOptions);
				}
			} else if (userCompaction?.compact) {
				result = await userCompaction.compact(compactionContext);
			} else {
				try {
					if (repeatedAgentic) {
						executedStrategy = "basic";
						result = await BUILTIN_COMPACTION_STRATEGIES.basic(builtinOptions);
					} else {
						if (effectiveMode === "auto" && strategy === "agentic") lastAgenticIteration.set(context.conversationId, context.iteration);
						result = await runBuiltinStrategy(builtinOptions);
					}
				} catch (error) {
					if (
						strategy !== "agentic" ||
						isCompactionCancellation(error, context.abortSignal)
					) {
						throw error;
					}
					config.logger?.log(
						"Agentic compaction failed; falling back to basic compaction",
						{
							severity: "warn",
							...describeCompactionError(error),
						},
					);
					executedStrategy = "basic";
					result = await BUILTIN_COMPACTION_STRATEGIES.basic(builtinOptions);
				}
			}
		} finally {
			context.abortSignal.removeEventListener("abort", recordCancellation);
		}

		if (effectiveMode === "auto") {
			const fits = (candidate: CoreCompactionResult | undefined, limit: number) => {
				if (!candidate?.messages.length) return false;
				const tokens = candidate.messages.reduce(
					(total, message) => total + estimateMessageTokens(message),
					0,
				);
				return usefulAutomaticCompaction(
					messageInputTokens, tokens, requestOverheadTokens, limit, candidate.messages.length,
				);
			};
			// Retain a safe partial shrink if the desired 50% target is
			// unattainable. Never reject it merely for missing that target.
			const partial = fits(result, requestTriggerTokens) ? result : undefined;
			const partialStrategy = executedStrategy;
			if (!fits(result, requestTargetTokens) && executedStrategy !== "basic" && !userCompaction.compact) {
				executedStrategy = "basic";
				result = await BUILTIN_COMPACTION_STRATEGIES.basic(builtinOptions);
			}
			if (!fits(result, Math.max(requestTargetTokens, requestTriggerTokens))) {
				result = partial;
				executedStrategy = partialStrategy;
			}
			// A bounded emergency attempt uses the actual available space
			// instead of the preferred target. It does not call a model.
			if (!result && hardOverflow && !userCompaction.compact) {
				executedStrategy = "basic";
				const ceiling = Math.floor(maxInputTokens);
				const emergencyTarget = translateRequestBudgetToMessages(ceiling, requestOverheadTokens);
				result = await BUILTIN_COMPACTION_STRATEGIES.basic({
					...builtinOptions,
					context: {
						...compactionContext,
						budget: {
							request: { ...compactionContext.budget.request, targetTokens: ceiling },
							messages: {
								...compactionContext.budget.messages,
								targetTokens: emergencyTarget,
								triggerTokens: emergencyTarget,
							},
						},
					},
				});
				if (!fits(result, ceiling)) result = undefined;
			}
			if (hardOverflow && !result) {
				throw new Error("Context preflight could not fit the request after compression. Reduce the latest input or configured output tokens, or increase the model context window.");
			}
			if (!result) previousRequestEstimate.set(context.conversationId, requestInputTokens);
		}

		const durationMs = Date.now() - startedAt;
		// Telemetry identity: surface the agent/conversation passed into the
		// prepareTurn so multi-agent runs can attribute compactions correctly.
		// `sessionId` is the host-owned session id (ulid). We fall back to the
		// conversation id when no sessionId is supplied (e.g. ad-hoc callers).
		const telemetryUlid = config.sessionId ?? context.conversationId;
		const telemetryIdentity = {
			agentId: context.agentId,
			conversationId: context.conversationId,
			parentAgentId: context.parentAgentId ?? undefined,
		};

		if (result?.messages) {
			const afterMessageTokens = result.messages.reduce(
				(total: number, message) => total + estimateMessageTokens(message),
				0,
			);
			const afterRequestTokens = requestOverheadTokens + afterMessageTokens;
			if (effectiveMode === "auto") {
				lastAutomaticAttempt.set(context.conversationId, afterMessageTokens);
				previousRequestEstimate.set(context.conversationId, afterRequestTokens);
			}
			config.logger?.log("Context compaction completed", {
				severity: "info",
				strategy: executedStrategy,
				maxInputTokens,
				messageInputTokens,
				apiInputTokens: apiMessageTokens,
				requestInputTokens,
				requestOverheadTokens,
				afterMessageTokens,
				afterRequestTokens,
				tokensSaved: requestInputTokens - afterRequestTokens,
				utilizationBefore: `${((requestInputTokens / maxInputTokens) * 100).toFixed(1)}%`,
				utilizationAfter: `${((afterRequestTokens / maxInputTokens) * 100).toFixed(1)}%`,
				thresholdTrigger: `${(COMPACTION_TRIGGER_RATIO * 100).toFixed(1)}%`,
				messagesBefore: beforeMessageCount,
				messagesAfter: result.messages.length,
				messagesRemoved: beforeMessageCount - result.messages.length,
			} as Record<string, unknown>);
			context.emitStatusNotice?.(`${noticePrefix}compacted`, {
				kind: statusReason,
				reason: statusReason,
				phase: "completed",
				iteration: context.iteration,
				tokensBefore: requestInputTokens,
				tokensAfter: afterRequestTokens,
				messagesBefore: beforeMessageCount,
				messagesAfter: result.messages.length,
				maxInputTokens,
			});
			captureCompactionExecuted(config.telemetry, {
				ulid: telemetryUlid,
				strategy: executedStrategy,
				mode: effectiveMode,
				messagesBefore: beforeMessageCount,
				messagesAfter: result.messages.length,
				messagesRemoved: beforeMessageCount - result.messages.length,
				tokensBefore: requestInputTokens,
				tokensAfter: afterRequestTokens,
				tokensSaved: requestInputTokens - afterRequestTokens,
				triggerTokens: requestTriggerTokens,
				maxInputTokens,
				thresholdRatio: COMPACTION_TRIGGER_RATIO,
				durationMs,
				// Matches the field name used by other TASK telemetry helpers
				// (e.g. captureTaskCompleted, captureToolUsage).
				provider: config.providerId,
				modelId: config.modelId,
				...telemetryIdentity,
			});
			if (
				result.budget &&
				(result.budget.actionCount > 0 || result.budget.warningCount > 0)
			) {
				captureCompactionBudgetEmergency(config.telemetry, {
					ulid: telemetryUlid,
					strategy: executedStrategy,
					mode: effectiveMode,
					policyIntent: result.budget.policyIntent,
					actionCount: result.budget.actionCount,
					warningCount: result.budget.warningCount,
					liveTailHandling: result.budget.liveTailHandling,
					provider: config.providerId,
					modelId: config.modelId,
					...telemetryIdentity,
				});
				context.emitStatusNotice?.("compaction-budget-adjusted", {
					kind: "compaction_budget_emergency",
					reason: "compaction_budget_emergency",
					iteration: context.iteration,
					policyIntent: result.budget.policyIntent,
					actionCount: result.budget.actionCount,
					warningCount: result.budget.warningCount,
				});
			}
		} else {
			context.emitStatusNotice?.(`${noticePrefix}compaction-skipped`, {
				kind: statusReason,
				reason: statusReason,
				phase: "skipped",
				iteration: context.iteration,
				maxInputTokens,
			});
			captureCompactionSkipped(config.telemetry, {
				ulid: telemetryUlid,
				strategy: executedStrategy,
				mode: effectiveMode,
				reason: "no_result",
				tokensBefore: requestInputTokens,
				triggerTokens: requestTriggerTokens,
				maxInputTokens,
				thresholdRatio: COMPACTION_TRIGGER_RATIO,
				durationMs,
				provider: config.providerId,
				modelId: config.modelId,
				...telemetryIdentity,
			});
		}

		return result;
	};
}

/**
 * Compaction policy for resuming a session imported from another coding agent.
 * The imported transcript keeps that agent's tool names and input schemas
 * verbatim, which a model continuing it may try to call, so the first turn
 * folds the whole foreign history into a summary before the model request
 * (manual mode, agentic strategy, nothing preserved but the new prompt).
 * Runs regardless of the session's auto-compaction setting, tags its status
 * notices with `importedFrom` so clients can label the wait, and on failure
 * falls back to the raw transcript. It makes one attempt per session start
 * (an aborted attempt does not count) and stands down once the working
 * context already opens with a compaction summary, which is how a resumed
 * sidecar presents; every other turn defers to `next`, the session's normal
 * compaction (if any).
 */
export function createImportedHistoryCompactionPrepareTurn(input: {
	config: Parameters<typeof createContextCompactionPrepareTurn>[0];
	/** Source tool id from the session's `importedFrom` metadata. */
	importedFrom: string;
	next?: ContextPipelinePrepareTurn;
}): ContextPipelinePrepareTurn {
	// Pass the live config through (not a copy) so the summary uses the
	// credentials and model current on the resumed turn.
	const summarize = createContextCompactionPrepareTurn(input.config, {
		mode: "manual",
		compaction: { enabled: true, strategy: "agentic", preserveRecentTokens: 0 },
	});
	let pending = summarize !== undefined;
	return async (context) => {
		if (pending && summarize && findLatestSummaryIndex(context.messages) < 0) {
			try {
				const result = await summarize({
					...context,
					emitStatusNotice: (message, metadata) =>
						context.emitStatusNotice?.(message, {
							...metadata,
							importedFrom: input.importedFrom,
						}),
				});
				pending = false;
				if (result?.messages) return result;
			} catch (error) {
				if (context.abortSignal.aborted) throw error;
				pending = false;
				input.config.logger?.log(
					"Failed to summarize imported session on resume; continuing with the raw transcript",
					{
						severity: "warn",
						sessionId: input.config.sessionId,
						...describeCompactionError(error),
					},
				);
			}
		}
		return input.next?.(context);
	};
}

export function createCompactionStateAwarePrepareTurn(input: {
	compact?: ContextPipelinePrepareTurn;
	getState?: () => SessionCompactionState | undefined;
	/**
	 * The runtime's provider-request transform (extension message builders +
	 * `MessageBuilder.buildForApi`), i.e. what produced `context.apiMessages`
	 * from `context.messages`. Re-compaction swaps in a projected transcript
	 * and must estimate against its API-safe form, not the raw projection.
	 */
	prepareApiMessages: (
		messages: CoreCompactionContext["messages"],
	) => Promise<CoreCompactionContext["messages"]>;
	/**
	 * Persist a freshly-computed compaction state. `sourceMessages` are the
	 * exact canonical messages the state's source-prefix hash was computed
	 * over; hosts must validate projection against these rather than a
	 * separately derived transcript, which can legally differ mid-turn and
	 * spuriously reject the write.
	 */
	saveState?: (
		state: SessionCompactionState,
		sourceMessages: CoreCompactionContext["messages"],
	) => void | Promise<void>;
}): ContextPipelinePrepareTurn {
	return async (context) => {
		const existingState = input.getState?.();
		const previousProjection = existingState
			? projectSessionCompactionState(existingState, context.messages)
			: undefined;
		const base = previousProjection ?? context.messages;
		const working = context.projectWorkingMessages?.(base) ?? base;
		const projectedMessages = previousProjection ? working : undefined;
		if (existingState && projectedMessages) {
			// Re-compaction intentionally starts from the compacted projection plus
			// canonical tail. This keeps automatic turns bounded without rebuilding a
			// full-transcript summary every turn; manual `/compact` is the path for a
			// fresh summary from canonical history.
			const result = input.compact
				? await input.compact({
						...context,
						messages: projectedMessages,
						apiMessages: await input.prepareApiMessages(projectedMessages),
					})
				: undefined;
			if (result?.messages) {
				const systemPrompt = result.systemPrompt ?? existingState.system_prompt;
				const nextState = createSessionCompactionState({
					sourceMessages: context.messages,
					compactedMessages: result.messages,
					conversationId: context.conversationId,
					systemPrompt,
				});
				await input.saveState?.(nextState, context.messages);
				return {
					...result,
					...(systemPrompt !== undefined ? { systemPrompt } : {}),
				};
			}
			return {
				messages: projectedMessages,
				...(result?.systemPrompt !== undefined
					? { systemPrompt: result.systemPrompt }
					: existingState.system_prompt !== undefined
						? { systemPrompt: existingState.system_prompt }
						: {}),
			};
		}
		const result = input.compact ? await input.compact(working === context.messages ? context : {
			...context,
			messages: working,
			apiMessages: await input.prepareApiMessages(working),
		}) : undefined;
		if (result?.messages) {
			const nextState = createSessionCompactionState({
				sourceMessages: context.messages,
				compactedMessages: result.messages,
				conversationId: context.conversationId,
				systemPrompt: result.systemPrompt,
			});
			await input.saveState?.(nextState, context.messages);
		}
		return result ?? (working !== context.messages ? { messages: working } : undefined);
	};
}
