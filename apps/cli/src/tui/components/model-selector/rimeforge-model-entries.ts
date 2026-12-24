// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import type {
	RimeforgeRecommendedModel,
	RimeforgeRecommendedModelsData,
} from "@rimeforge/core";

export type RimeforgeModelPickerTier = "recommended" | "subscribed" | "free";

export interface RimeforgeModelPickerItem {
	kind: "model";
	model: RimeforgeRecommendedModel;
	tier: RimeforgeModelPickerTier;
}

export interface RimeforgeModelPickerBrowse {
	kind: "browse";
}

export type RimeforgeModelPickerEntry =
	| RimeforgeModelPickerItem
	| RimeforgeModelPickerBrowse;

export const RIMEFORGE_MODEL_PICKER_TIER_LABELS: Record<
	RimeforgeModelPickerTier,
	string
> = {
	recommended: "Recommended",
	subscribed: "Subscribed",
	free: "Free",
};

// Featured entries for the sectioned picker, keyed by provider: rimeforge gets
// Recommended/Free with a browse-all escape into the full catalog; rimeforge-pass
// gets Subscribed/Free (see buildRimeforgePassModelEntries for why no browse-all).
export function buildFeaturedModelEntries(
	providerId: string,
	data: RimeforgeRecommendedModelsData,
): RimeforgeModelPickerEntry[] {
	return providerId === "rimeforge-pass"
		? buildRimeforgePassModelEntries(data)
		: buildRimeforgeModelEntries(data);
}

function buildRimeforgeModelEntries(
	data: RimeforgeRecommendedModelsData,
): RimeforgeModelPickerEntry[] {
	const entries: RimeforgeModelPickerEntry[] = [];
	for (const m of data.recommended) {
		entries.push({ kind: "model", model: m, tier: "recommended" });
	}
	for (const m of data.free) {
		entries.push({ kind: "model", model: m, tier: "free" });
	}
	entries.push({ kind: "browse" });
	return entries;
}

// Shown under the Free section header when picking a model for RimeforgePass
export const RIMEFORGE_PASS_FREE_SECTION_DESCRIPTION =
	"Try with limited usage, separate from RimeforgePass quota.";

// RimeforgePass shows the subscription's models plus the Rimeforge free models — both
// providers hit the same Rimeforge API, so free models are selectable in place
// (they ride usage billing at $0 instead of the subscription quota).
// No "browse all" entry when the rimeforgePass bucket is populated: unlike rimeforge,
// the RimeforgePass catalog contains exactly these two buckets, so the sections
// already list every selectable model. An empty rimeforgePass bucket means the
// fetch fell back to the bundled list (which has no pass models) — without an
// escape into the full catalog a subscriber could only pick free models, so
// browse-all comes back in that degraded mode.
function buildRimeforgePassModelEntries(
	data: RimeforgeRecommendedModelsData,
): RimeforgeModelPickerEntry[] {
	const entries: RimeforgeModelPickerEntry[] = [];
	for (const m of data.rimeforgePass) {
		entries.push({ kind: "model", model: m, tier: "subscribed" });
	}
	for (const m of data.free) {
		entries.push({ kind: "model", model: m, tier: "free" });
	}
	if (data.rimeforgePass.length === 0) {
		entries.push({ kind: "browse" });
	}
	return entries;
}

// The quota explainer only makes sense in the RimeforgePass picker, which is the
// only picker that has a "subscribed" section
export function freeTierDescriptionFor(
	entries: RimeforgeModelPickerEntry[],
): string | undefined {
	const isRimeforgePassPicker = entries.some(
		(entry) => entry.kind === "model" && entry.tier === "subscribed",
	);
	return isRimeforgePassPicker ? RIMEFORGE_PASS_FREE_SECTION_DESCRIPTION : undefined;
}
