// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
export const YACF_REASONING_STYLES = ["native", "compact", "symbolic", "adaptive"] as const
export type YacfReasoningStyle = (typeof YACF_REASONING_STYLES)[number]

export function normalizeYacfReasoningStyle(value: unknown): YacfReasoningStyle {
	if (value === undefined || value === null || value === "" || value === "native") return "native"
	if (value === "compact" || value === "symbolic" || value === "adaptive") return value
	throw new Error("Unsupported reasoning style.")
}

const instructions: Record<Exclude<YacfReasoningStyle, "native">, string> = {
	compact: "Keep internal reasoning concise: use short draft notes, omit redundant narration, and reference facts instead of repeating them. Expand only when necessary for correctness.",
	symbolic: "When useful, use compact equations, invariants, predicates, short identifiers, and state transitions for internal reasoning instead of lengthy prose. Define ambiguous symbols. Do not encode text as token IDs, invent opaque codes, or sacrifice precision.",
	adaptive: "For routine steps, use concise draft notes, invariants, equations and short references rather than verbose internal narration. For complex debugging, ambiguous requirements, architecture, security, or failed tests, reason as thoroughly as necessary and verify assumptions. Escalate detail on uncertainty; correctness takes precedence over token savings.",
}

/** Native has zero additional prompt overhead. Never modify tool schemas or user messages. */
export function applyYacfReasoningStyle(systemPrompt: string, style: YacfReasoningStyle): string {
	if (style === "native") return systemPrompt
	return `${systemPrompt}\n\n# Reasoning efficiency (experimental)\n\n${instructions[style]} Preserve all user requirements, tool protocols, safety constraints, and verification steps. Keep final answers and code clear and complete; this preference applies to internal deliberation only.`
}
