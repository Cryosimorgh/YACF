// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { estimateRequestInputTokens, type MessageWithMetadata, type ModelInfo } from "@rimeforge/shared";
import { createTokenEstimator, resolveEffectiveMaxInputTokens } from "./compaction-shared";
import { reserveOutput } from "./yacf-compaction-policy";
import type { YacfMemory } from "./yacf-memory";

/** Bounded structural prepass. Partition by newline where practical without
 * a separate model call containing the oversized prompt. */
export function planYacfInput(text: string, maxChars = 3200) {
	const chunks: { offset: number; end: number; heading: string }[] = [];
	maxChars = Math.max(1, Math.min(3600, Math.floor(maxChars) || 3200));
	for (let offset = 0; offset < text.length;) {
		let end = Math.min(text.length, offset + maxChars);
		if (end < text.length) {
			const newline = text.lastIndexOf("\n", end - 1);
			if (newline >= offset + Math.floor(maxChars / 2)) end = newline + 1;
		}
		const heading = text.slice(offset, Math.min(end, offset + 160)).split(/\r?\n/).find(line => line.trim())?.trim().slice(0, 100) || "(continued)";
		chunks.push({ offset, end, heading });
		offset = end;
	}
	return chunks;
}

/** Preserve exact oversized text in the task journal. Replace only the request
 * projection, never canonical messages, and never alter tool-call/result pairs. */
export function projectYacfLargeInputs(input: {
	messages: MessageWithMetadata[];
	systemPrompt: string;
	tools: unknown[];
	modelInfo?: ModelInfo;
	outputTokens?: number;
	memory: Pick<YacfMemory, "record">;
}): MessageWithMetadata[] {
	const limit = resolveEffectiveMaxInputTokens(input.modelInfo ?? {});
	if (limit === undefined) return input.messages;
	const budget = reserveOutput(limit, input.modelInfo?.contextWindow, input.outputTokens);
	const overhead = estimateRequestInputTokens({ systemPrompt: input.systemPrompt, messages: [], tools: input.tools });
	const available = budget - overhead;
	if (available <= 1024) return input.messages;
	const estimate = createTokenEstimator();
	const threshold = Math.floor(available * 0.55);
	let changed = false;
	const projected = input.messages.map((message) => {
		if (message.role !== "user" || estimate(message) <= threshold || message.metadata?.displayOnly === true) return message;
		if (Array.isArray(message.content) && message.content.some((part) => part.type === "tool_result" || part.type === "tool_use")) return message;
		const replace = (text: string, cap: number): string => {
			if (estimate({ role: "user", content: text }) <= cap) return text;
			const id = input.memory.record("input", "oversized original user text", text);
			const chunks = planYacfInput(text);
			const planId = input.memory.record("input", "oversized input chunk plan " + id, JSON.stringify(chunks));
			changed = true;
			return "The following user input was offloaded verbatim before inference because it exceeds the working budget. " +
				"Record ID: " + id + "; characters: " + text.length + "; chunk plan record: " + planId + "; chunks: " + chunks.length +
				". Use context_memory read with id, offset and chars (follow next until null). " +
				"Read the chunk plan and original pages incrementally. Build a deduplicated requirement checklist, then execute bounded subtasks and verify all requirements. Do not treat this preview as the full request. " +
				"Preview:\n" + text.slice(0, Math.min(800, Math.floor(cap / 2)));
		};
		if (typeof message.content === "string") {
			const content = replace(message.content, threshold);
			return content === message.content ? message : { ...message, content };
		}
		const textParts = message.content.filter((part) => part.type === "text").length;
		const cap = Math.max(256, Math.floor(threshold / Math.max(1, textParts)));
		const content = message.content.map((part) => part.type === "text" ? { ...part, text: replace(part.text, cap) } : part);
		return { ...message, content };
	});
	return changed ? projected : input.messages;
}
