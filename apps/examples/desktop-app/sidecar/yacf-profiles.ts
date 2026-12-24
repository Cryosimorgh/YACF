// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
//
// YACF profiles: user-defined OpenAI-compatible model endpoints with a
// reasoning-effort override and a reasoning-style prompt preference.
// Ported from apps/vscode/src/sdk/yacf-profile-policy.ts and
// yacf-reasoning-style.ts; persistence follows the JSON-file store pattern in
// ./keybindings.ts under <data dir>/settings/clients/desktop/.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { resolveRimeforgeDataDir } from "@rimeforge/shared/storage";

// ── Reasoning style (ported from yacf-reasoning-style.ts) ─────────────

export const YACF_REASONING_STYLES = [
	"native",
	"compact",
	"symbolic",
	"adaptive",
] as const;
export type YacfReasoningStyle = (typeof YACF_REASONING_STYLES)[number];

export function normalizeYacfReasoningStyle(value: unknown): YacfReasoningStyle {
	if (
		value === undefined ||
		value === null ||
		value === "" ||
		value === "native"
	) {
		return "native";
	}
	if (value === "compact" || value === "symbolic" || value === "adaptive") {
		return value;
	}
	throw new Error("Unsupported reasoning style.");
}

const REASONING_STYLE_INSTRUCTIONS: Record<
	Exclude<YacfReasoningStyle, "native">,
	string
> = {
	compact:
		"Keep internal reasoning concise: use short draft notes, omit redundant narration, and reference facts instead of repeating them. Expand only when necessary for correctness.",
	symbolic:
		"When useful, use compact equations, invariants, predicates, short identifiers, and state transitions for internal reasoning instead of lengthy prose. Define ambiguous symbols. Do not encode text as token IDs, invent opaque codes, or sacrifice precision.",
	adaptive:
		"For routine steps, use concise draft notes, invariants, equations and short references rather than verbose internal narration. For complex debugging, ambiguous requirements, architecture, security, or failed tests, reason as thoroughly as necessary and verify assumptions. Escalate detail on uncertainty; correctness takes precedence over token savings.",
};

/** Native has zero additional prompt overhead. Never modify tool schemas or user messages. */
export function applyYacfReasoningStyle(
	systemPrompt: string,
	style: YacfReasoningStyle,
): string {
	if (style === "native") return systemPrompt;
	return `${systemPrompt}\n\n# Reasoning efficiency (experimental)\n\n${REASONING_STYLE_INSTRUCTIONS[style]} Preserve all user requirements, tool protocols, safety constraints, and verification steps. Keep final answers and code clear and complete; this preference applies to internal deliberation only.`;
}

// ── Reasoning effort (ported from yacf-profile-policy.ts) ─────────────

export const YACF_REASONING_EFFORTS = [
	"default",
	"none",
	"low",
	"medium",
	"high",
	"xhigh",
] as const;
export type YacfReasoningEffort = (typeof YACF_REASONING_EFFORTS)[number];

export function normalizeYacfReasoningEffort(value?: unknown): YacfReasoningEffort {
	const effort = typeof value === "string" ? value : undefined;
	if (!effort || effort === "default") return "default";
	if (
		effort === "none" ||
		effort === "low" ||
		effort === "medium" ||
		effort === "high" ||
		effort === "xhigh"
	) {
		return effort;
	}
	throw new Error("Unsupported reasoning effort.");
}

/** Default deliberately omits reasoning parameters for incompatible servers. */
export function yacfReasoningPatch(
	value?: string,
): { enabled: boolean; effort?: string } | null {
	const effort = normalizeYacfReasoningEffort(value);
	if (effort === "default") return null;
	if (effort === "none") return { enabled: false };
	return { enabled: true, effort };
}

// ── Profile validation (ported from yacf-profile-policy.ts) ───────────

export interface YacfProfileFields {
	id: string;
	name: string;
	baseUrl: string;
	modelId: string;
	contextWindow: number;
	maxTokens: number;
	supportsVision: boolean;
	reasoningEffort?: string;
	reasoningStyle?: string;
}

export interface YacfStoredProfile extends YacfProfileFields {
	apiKey: string;
	reasoningEffort: YacfReasoningEffort;
	reasoningStyle: YacfReasoningStyle;
}

/** Discovery must not edit the live provider or reuse another server's key. */
export function validateDiscoveryEndpoint(raw: string): string {
	const baseUrl = raw.trim().replace(/\/+$/, "");
	let endpoint: URL;
	try {
		endpoint = new URL(baseUrl);
	} catch {
		throw new Error("Enter a valid API base URL.");
	}
	if (
		!["http:", "https:"].includes(endpoint.protocol) ||
		endpoint.username ||
		endpoint.password ||
		endpoint.search ||
		endpoint.hash
	) {
		throw new Error(
			"Use an HTTP(S) API base URL without embedded credentials, query or fragment.",
		);
	}
	return baseUrl;
}

/** Validate a complete profile before touching the live provider. */
export function validateYacfProfile(
	fields: YacfProfileFields,
	apiKey: string | undefined,
	old?: YacfStoredProfile,
): YacfStoredProfile {
	const name = fields.name.trim();
	const modelId = fields.modelId.trim();
	const baseUrl = fields.baseUrl.trim().replace(/\/+$/, "");
	if (!fields.id.trim()) throw new Error("Profile ID is required.");
	if (!name || !modelId) {
		throw new Error("Profile name and model ID are required.");
	}
	validateDiscoveryEndpoint(baseUrl);
	const contextWindow = fields.contextWindow;
	const maxTokens = fields.maxTokens;
	if (
		!Number.isSafeInteger(contextWindow) ||
		contextWindow < 1024 ||
		contextWindow > 2147483647 ||
		!Number.isSafeInteger(maxTokens) ||
		maxTokens < 1 ||
		maxTokens >= contextWindow - 512
	) {
		throw new Error(
			"Context window must be at least 1024 tokens; output limit must leave over 512 input tokens.",
		);
	}
	// Never reuse a saved key when the user changes its destination.
	const key = apiKey?.trim() || (old?.baseUrl === baseUrl ? old.apiKey : "");
	if (!key) {
		throw new Error(
			"Enter this server's API key (or a dummy key for a server that accepts one).",
		);
	}
	return {
		id: fields.id.trim(),
		name,
		baseUrl,
		modelId,
		contextWindow,
		maxTokens,
		supportsVision: fields.supportsVision,
		reasoningEffort: normalizeYacfReasoningEffort(fields.reasoningEffort),
		reasoningStyle: normalizeYacfReasoningStyle(fields.reasoningStyle),
		apiKey: key,
	};
}

/** Profiles surfaced to clients never carry the raw key. */
export function redactYacfProfile(
	profile: YacfStoredProfile,
): Omit<YacfStoredProfile, "apiKey"> & { hasApiKey: boolean } {
	const { apiKey, ...fields } = profile;
	return {
		...fields,
		reasoningEffort: normalizeYacfReasoningEffort(fields.reasoningEffort),
		reasoningStyle: normalizeYacfReasoningStyle(fields.reasoningStyle),
		hasApiKey: !!apiKey,
	};
}

// ── JSON file store (mirrors ./keybindings.ts) ────────────────────────

export type YacfProfilesFile = {
	version: 1;
	profiles: Record<string, YacfStoredProfile>;
};

const MAX_PROFILES = 64;
const MAX_FIELD_LENGTH = 512;

export function resolveYacfProfilesPath(): string {
	return join(
		resolveRimeforgeDataDir(),
		"settings",
		"clients",
		"desktop",
		"yacf-profiles.json",
	);
}

/** Drops anything malformed so a hand-edited file can never break the app. */
export function sanitizeYacfProfiles(value: unknown): YacfProfilesFile {
	const profiles: Record<string, YacfStoredProfile> = {};
	const raw =
		value && typeof value === "object"
			? (value as { profiles?: unknown }).profiles
			: undefined;
	if (raw && typeof raw === "object" && !Array.isArray(raw)) {
		for (const [id, entry] of Object.entries(raw).slice(0, MAX_PROFILES)) {
			const clean = cleanStoredProfile(entry);
			if (clean) profiles[id] = clean;
		}
	}
	return { version: 1, profiles };
}

function cleanStoredProfile(
	entry: unknown,
): YacfStoredProfile | undefined {
	if (!entry || typeof entry !== "object") return undefined;
	const candidate = entry as Record<string, unknown>;
	const name = candidate.name;
	const baseUrl = candidate.baseUrl;
	const modelId = candidate.modelId;
	const contextWindow = candidate.contextWindow;
	const maxTokens = candidate.maxTokens;
	const supportsVision = candidate.supportsVision;
	const apiKey = candidate.apiKey;
	if (typeof name !== "string" || name.trim().length === 0) return undefined;
	if (typeof baseUrl !== "string" || baseUrl.length > MAX_FIELD_LENGTH) {
		return undefined;
	}
	if (typeof modelId !== "string" || modelId.trim().length === 0) {
		return undefined;
	}
	if (
		typeof contextWindow !== "number" ||
		!Number.isSafeInteger(contextWindow) ||
		contextWindow < 1024
	) {
		return undefined;
	}
	if (
		typeof maxTokens !== "number" ||
		!Number.isSafeInteger(maxTokens) ||
		maxTokens < 1
	) {
		return undefined;
	}
	let reasoningEffort: YacfReasoningEffort;
	let reasoningStyle: YacfReasoningStyle;
	try {
		reasoningEffort = normalizeYacfReasoningEffort(candidate.reasoningEffort);
		reasoningStyle = normalizeYacfReasoningStyle(candidate.reasoningStyle);
	} catch {
		// Unrecognized enum values fall back to the safe defaults rather
		// than dropping the whole profile.
		reasoningEffort = "default";
		reasoningStyle = "native";
	}
	return {
		id: String(candidate.id ?? ""),
		name: name.trim(),
		baseUrl: baseUrl.trim().replace(/\/+$/, ""),
		modelId: modelId.trim(),
		contextWindow,
		maxTokens,
		supportsVision: supportsVision === true,
		apiKey: typeof apiKey === "string" ? apiKey : "",
		reasoningEffort,
		reasoningStyle,
	};
}

export function readYacfProfiles(): YacfProfilesFile {
	try {
		return sanitizeYacfProfiles(
			JSON.parse(readFileSync(resolveYacfProfilesPath(), "utf8")),
		);
	} catch {
		return { version: 1, profiles: {} };
	}
}

export function writeYacfProfiles(value: unknown): YacfProfilesFile {
	const next = sanitizeYacfProfiles(value);
	const filePath = resolveYacfProfilesPath();
	mkdirSync(dirname(filePath), { recursive: true });
	// Avoid leaving a torn file if the process exits mid-write.
	const tempPath = `${filePath}.${process.pid}.tmp`;
	writeFileSync(tempPath, `${JSON.stringify(next, null, 2)}\n`, "utf8");
	renameSync(tempPath, filePath);
	return next;
}