// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import {
	type RimeforgeSubscriptionPlan,
	extractRimeforgeFreeModelLimitResetTime,
	extractRimeforgePassLimitMessage,
	getRimeforgeOrgIndividualInferenceSubscriptionMessage,
	isRimeforgeFreeModelLimitError,
	isRimeforgeFreeModelLimitMessage,
	isRimeforgeModelNotFoundMessage,
	isRimeforgeNotSubscribedError,
	isRimeforgeNotSubscribedMessage,
	isRimeforgeOrgIndividualInferenceSubscriptionError,
	isRimeforgeOrgIndividualInferenceSubscriptionMessage,
	isRimeforgePassLimitError,
	isRimeforgePassLimitMessage,
} from "@rimeforge/core";

import { getRimeforgeEnvironmentConfig } from "@rimeforge/shared";

export { getRimeforgeOrgIndividualInferenceSubscriptionMessage };

export function getCliSubscriptionUrl(): string {
	return new URL(
		`/dashboard/subscription?personal=true`,
		getRimeforgeEnvironmentConfig().appBaseUrl,
	).toString();
}

export function getCliNotSubscribedMessage(): string {
	return `No access to RimeforgePass subscription models yet. Subscribe to RimeforgePass, the low cost open weights model coding plan: ${getCliSubscriptionUrl()}`;
}

export function getCliRimeforgePassLimitMessage(message: string): string {
	const detail = getRimeforgePassLimitDetailMessage(message) ?? message.trim();
	const lines = [
		"RimeforgePass limit reached",
		detail,
		"Switch to Rimeforge usage-based billing and retry with the Rimeforge provider.",
		"Interactive CLI: open the model selector with /model, choose Rimeforge, then retry.",
		"Headless CLI: rerun with --provider rimeforge.",
	];
	return lines.filter((line) => line.trim().length > 0).join("\n");
}

const RIMEFORGE_FREE_MODEL_PREFIX = "rimeforge-free/";
const RIMEFORGE_FREE_PROMOTION_ENDED_HEADER = "Free model promotion ended";
const RIMEFORGE_FREE_MODEL_LIMIT_HEADER = "Daily free model limit reached";

export function getCliRimeforgeFreePromotionEndedMessage(): string {
	return [
		RIMEFORGE_FREE_PROMOTION_ENDED_HEADER,
		"The free promotion for this model has ended and it is no longer available.",
		"Select another model to continue.",
		"Open the model selector with /model.",
	].join("\n");
}

export function getCliRimeforgeFreeModelLimitMessage(message: string): string {
	const resetTime = extractRimeforgeFreeModelLimitResetTime(message);
	return [
		RIMEFORGE_FREE_MODEL_LIMIT_HEADER,
		"You've reached today's free usage limit for this model.",
		resetTime
			? `Try again in ${resetTime} or select another model.`
			: "Try again later or select another model.",
		"Open the model selector with /model.",
	].join("\n");
}

export function getIndividualPlanFeatures(
	plans: RimeforgeSubscriptionPlan[],
): string[] {
	const planWithFeatures = plans.find((plan) => plan.interval === "Monthly");

	return planWithFeatures?.features?.included ?? [];
}

function isFormattedRimeforgePassSubscriptionMessage(message: string): boolean {
	const normalized = message.trim().toLowerCase();
	return (
		normalized.includes("no access to rimeforgepass subscription models yet") &&
		normalized.includes("subscribe to rimeforgepass")
	);
}

export function isRimeforgePassSubscriptionError(error: unknown): boolean {
	if (isRimeforgeNotSubscribedError(error)) {
		return true;
	}
	if (error instanceof Error) {
		return (
			error.name === "RimeforgeNotSubscribedError" ||
			isRimeforgeNotSubscribedMessage(error.message) ||
			isFormattedRimeforgePassSubscriptionMessage(error.message)
		);
	}
	return (
		typeof error === "string" &&
		(isRimeforgeNotSubscribedMessage(error) ||
			isFormattedRimeforgePassSubscriptionMessage(error))
	);
}

export function isRimeforgeOrgIndividualInferenceSubscriptionErrorMessage(
	error: unknown,
): boolean {
	if (isRimeforgeOrgIndividualInferenceSubscriptionError(error)) {
		return true;
	}
	if (error instanceof Error) {
		return (
			error.name === "RimeforgeOrgIndividualInferenceSubscriptionError" ||
			isRimeforgeOrgIndividualInferenceSubscriptionMessage(error.message) ||
			error.message === getRimeforgeOrgIndividualInferenceSubscriptionMessage()
		);
	}
	return (
		typeof error === "string" &&
		(isRimeforgeOrgIndividualInferenceSubscriptionMessage(error) ||
			error === getRimeforgeOrgIndividualInferenceSubscriptionMessage())
	);
}

export function getRimeforgePassLimitDetailMessage(
	error: unknown,
): string | undefined {
	return extractRimeforgePassLimitMessage(
		error instanceof Error ? error.message : String(error),
	);
}

export function isRimeforgePassLimitErrorMessage(error: unknown): boolean {
	if (isRimeforgePassLimitError(error)) {
		return true;
	}
	if (error instanceof Error) {
		return (
			error.name === "RimeforgePassLimitError" ||
			isRimeforgePassLimitMessage(error.message)
		);
	}
	return typeof error === "string" && isRimeforgePassLimitMessage(error);
}

// Detects that a deleted free model was requested: the backend answers "model
// not found" once a free promotion ends and the rimeforge-free/ model is removed.
// The modelId gate keeps regular model-not-found errors on their generic path.
export function isRimeforgeFreePromotionEndedErrorMessage(
	error: unknown,
	modelId?: string,
): boolean {
	const message =
		error instanceof Error
			? error.message
			: typeof error === "string"
				? error
				: "";
	if (
		message
			.toLowerCase()
			.includes(RIMEFORGE_FREE_PROMOTION_ENDED_HEADER.toLowerCase())
	) {
		return true;
	}
	if (!modelId?.startsWith(RIMEFORGE_FREE_MODEL_PREFIX)) {
		return false;
	}
	return isRimeforgeModelNotFoundMessage(message);
}

export function isRimeforgeFreeModelLimitErrorMessage(error: unknown): boolean {
	if (isRimeforgeFreeModelLimitError(error)) {
		return true;
	}
	if (error instanceof Error) {
		return (
			error.name === "RimeforgeFreeModelLimitError" ||
			isRimeforgeFreeModelLimitMessage(error.message)
		);
	}
	return (
		typeof error === "string" &&
		(error
			.toLowerCase()
			.includes(RIMEFORGE_FREE_MODEL_LIMIT_HEADER.toLowerCase()) ||
			isRimeforgeFreeModelLimitMessage(error))
	);
}

export function formatCliErrorMessage(
	error: unknown,
	options?: { modelId?: string },
): string {
	if (isRimeforgePassSubscriptionError(error)) {
		return getCliNotSubscribedMessage();
	}
	if (isRimeforgeOrgIndividualInferenceSubscriptionErrorMessage(error)) {
		return getRimeforgeOrgIndividualInferenceSubscriptionMessage();
	}
	if (isRimeforgePassLimitErrorMessage(error)) {
		return getCliRimeforgePassLimitMessage(
			error instanceof Error ? error.message : String(error),
		);
	}
	if (isRimeforgeFreeModelLimitErrorMessage(error)) {
		return getCliRimeforgeFreeModelLimitMessage(
			error instanceof Error ? error.message : String(error),
		);
	}
	if (isRimeforgeFreePromotionEndedErrorMessage(error, options?.modelId)) {
		return getCliRimeforgeFreePromotionEndedMessage();
	}
	if (error instanceof Error) {
		return error.message;
	}
	return String(error);
}
