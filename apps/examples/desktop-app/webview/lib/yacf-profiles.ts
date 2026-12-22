// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
//
// Webview client for the YACF profile commands (sidecar/commands.ts):
// user-defined OpenAI-compatible endpoints with a reasoning-effort override
// and a reasoning-style prompt preference. The sidecar persists profiles to
// <data>/settings/clients/desktop/yacf-profiles.json and redacts the API key
// in every response; the enums below mirror sidecar/yacf-profiles.ts.
"use client";

import { useEffect, useState } from "react";
import { desktopClient } from "@/lib/desktop-client";

export const YACF_REASONING_EFFORTS = [
	"default",
	"none",
	"low",
	"medium",
	"high",
	"xhigh",
] as const;
export type YacfReasoningEffort = (typeof YACF_REASONING_EFFORTS)[number];

export const YACF_REASONING_STYLES = [
	"native",
	"compact",
	"symbolic",
	"adaptive",
] as const;
export type YacfReasoningStyle = (typeof YACF_REASONING_STYLES)[number];

/** Profile fields as accepted by `save_yacf_profile` (mirrors YacfProfileFields). */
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

/** Sidecar responses never carry the raw key. */
export interface YacfRedactedProfile {
	id: string;
	name: string;
	baseUrl: string;
	modelId: string;
	contextWindow: number;
	maxTokens: number;
	supportsVision: boolean;
	reasoningEffort: YacfReasoningEffort;
	reasoningStyle: YacfReasoningStyle;
	hasApiKey: boolean;
}

export type YacfProfileMap = Record<string, YacfRedactedProfile>;

export async function listYacfProfiles(): Promise<YacfProfileMap> {
	return desktopClient.invoke<YacfProfileMap>("get_yacf_profiles");
}

export async function saveYacfProfile(input: {
	profile: YacfProfileFields;
	/** Omit to keep the saved key; required when adding or when baseUrl changed. */
	apiKey?: string;
	/** Existing profile id when editing; tells the sidecar whose key may be reused. */
	id?: string;
}): Promise<YacfRedactedProfile> {
	return desktopClient.invoke<YacfRedactedProfile>("save_yacf_profile", {
		id: input.id,
		profile: input.profile,
		apiKey: input.apiKey,
	});
}

export async function deleteYacfProfile(
	id: string,
): Promise<{ deleted: string }> {
	return desktopClient.invoke<{ deleted: string }>("delete_yacf_profile", {
		id,
	});
}

/**
 * Live YACF profiles. Re-reads on `yacf_profiles_changed` broadcasts and when
 * the window refocuses, so edits from another window or the file watcher show
 * up without a remount.
 */
export function useYacfProfiles(): {
	profiles: YacfProfileMap;
	loading: boolean;
	error: string | null;
	refresh: () => void;
} {
	const [profiles, setProfiles] = useState<YacfProfileMap>({});
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);

	const refresh = () => {
		void listYacfProfiles()
			.then((payload) => {
				setProfiles(payload);
				setError(null);
			})
			.catch((cause) => {
				setError(cause instanceof Error ? cause.message : String(cause));
			})
			.finally(() => setLoading(false));
	};

	useEffect(() => {
		refresh();
		const unsubscribe = desktopClient.subscribe(
			"yacf_profiles_changed",
			(payload: unknown) => {
				const next = (payload as { profiles?: YacfProfileMap } | undefined)
					?.profiles;
				if (next) {
					setProfiles(next);
					setError(null);
				}
			},
		);
		const onVisibilityChange = () => {
			if (document.visibilityState === "visible") refresh();
		};
		document.addEventListener("visibilitychange", onVisibilityChange);
		return () => {
			unsubscribe();
			document.removeEventListener("visibilitychange", onVisibilityChange);
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	return { profiles, loading, error, refresh };
}