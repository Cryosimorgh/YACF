// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { getRimeforgeEnvironmentConfig } from "@rimeforge/shared/browser";

export const RIMEFORGE_NOT_SUBSCRIBED_RESPONSE_MESSAGE =
	"the user is not subscribed to required model plan";
const RIMEFORGE_NOT_SUBSCRIBED_FORMATTED_MESSAGE_PREFIX =
	"no access to rimeforgepass subscription models yet. subscribe to rimeforgepass";
export const RIMEFORGE_ORG_INDIVIDUAL_INFERENCE_SUBSCRIPTION_RESPONSE_MESSAGE =
	"organization accounts cannot use individual model inference subscriptions";

const RIMEFORGE_PASS_LIMIT_PREFIX = "you have reached your";
const RIMEFORGE_PASS_LIMIT_MARKER = "rimeforgepass limit";
const RIMEFORGE_PASS_LIMIT_SUFFIX = "please try again later.";
const RIMEFORGE_FREE_MODEL_LIMIT_MARKER = "free limit reached on model";
const RIMEFORGE_FREE_MODEL_LIMIT_RETRY_MARKER = "try again in ";
const RIMEFORGE_MODEL_NOT_FOUND_MARKER = "model not found";

function findRimeforgePassLimitMessageBounds(
	text: string,
): { start: number; end: number } | undefined {
	const normalized = text.toLowerCase();
	const start = normalized.indexOf(RIMEFORGE_PASS_LIMIT_PREFIX);
	if (start === -1) {
		return undefined;
	}

	const suffixStart = normalized.indexOf(RIMEFORGE_PASS_LIMIT_SUFFIX, start);
	if (suffixStart === -1) {
		return undefined;
	}

	const end = suffixStart + RIMEFORGE_PASS_LIMIT_SUFFIX.length;
	if (!normalized.slice(start, end).includes(RIMEFORGE_PASS_LIMIT_MARKER)) {
		return undefined;
	}

	return { start, end };
}

export function getRimeforgePassSubscriptionUrl(): string {
	return `${new URL(
		"/dashboard/subscription?personal=true",
		getRimeforgeEnvironmentConfig().appBaseUrl,
	).toString()}`;
}

export function getRimeforgeNotSubscribedMessage(): string {
	return `No access to RimeforgePass subscription models yet. Subscribe to RimeforgePass, the low cost open weights model coding plan: ${getRimeforgePassSubscriptionUrl()}`;
}

export class RimeforgeNotSubscribedError extends Error {
	public readonly providerId?: string;

	constructor(providerId?: string) {
		super(getRimeforgeNotSubscribedMessage());
		this.name = "RimeforgeNotSubscribedError";
		this.providerId = providerId;
	}
}

export function getRimeforgeOrgIndividualInferenceSubscriptionMessage(): string {
	return "Organization accounts cannot use RimeforgePass subscriptions. Go to /account -> change account to switch to your personal account for RimeforgePass";
}

export class RimeforgeOrgIndividualInferenceSubscriptionError extends Error {
	public readonly providerId?: string;

	constructor(providerId?: string) {
		super(getRimeforgeOrgIndividualInferenceSubscriptionMessage());
		this.name = "RimeforgeOrgIndividualInferenceSubscriptionError";
		this.providerId = providerId;
	}
}

export class RimeforgePassLimitError extends Error {
	public readonly providerId?: string;

	constructor(message: string, providerId?: string) {
		super(message);
		this.name = "RimeforgePassLimitError";
		this.providerId = providerId;
	}
}

export class RimeforgeFreeModelLimitError extends Error {
	public readonly providerId?: string;

	constructor(message: string, providerId?: string) {
		super(message);
		this.name = "RimeforgeFreeModelLimitError";
		this.providerId = providerId;
	}
}

export function isRimeforgeNotSubscribedError(
	error: unknown,
): error is RimeforgeNotSubscribedError {
	return error instanceof RimeforgeNotSubscribedError;
}

export function isRimeforgeOrgIndividualInferenceSubscriptionError(
	error: unknown,
): error is RimeforgeOrgIndividualInferenceSubscriptionError {
	return error instanceof RimeforgeOrgIndividualInferenceSubscriptionError;
}

export function isRimeforgePassLimitError(
	error: unknown,
): error is RimeforgePassLimitError {
	return error instanceof RimeforgePassLimitError;
}

export function isRimeforgeFreeModelLimitError(
	error: unknown,
): error is RimeforgeFreeModelLimitError {
	return error instanceof RimeforgeFreeModelLimitError;
}

export function isRimeforgeNotSubscribedMessage(text: string): boolean {
	const normalized = text.trim().toLowerCase();
	return (
		normalized.includes(RIMEFORGE_NOT_SUBSCRIBED_RESPONSE_MESSAGE) ||
		normalized.includes(RIMEFORGE_NOT_SUBSCRIBED_FORMATTED_MESSAGE_PREFIX)
	);
}

export function isRimeforgeOrgIndividualInferenceSubscriptionMessage(
	text: string,
): boolean {
	return text
		.toLowerCase()
		.includes(RIMEFORGE_ORG_INDIVIDUAL_INFERENCE_SUBSCRIPTION_RESPONSE_MESSAGE);
}

export function isRimeforgePassLimitMessage(text: string): boolean {
	return findRimeforgePassLimitMessageBounds(text) !== undefined;
}

export function extractRimeforgePassLimitMessage(text: string): string | undefined {
	const bounds = findRimeforgePassLimitMessageBounds(text);
	return bounds ? text.slice(bounds.start, bounds.end) : undefined;
}

export function isRimeforgeFreeModelLimitMessage(text: string): boolean {
	return text.toLowerCase().includes(RIMEFORGE_FREE_MODEL_LIMIT_MARKER);
}

export function isRimeforgeModelNotFoundMessage(text: string): boolean {
	return text.toLowerCase().includes(RIMEFORGE_MODEL_NOT_FOUND_MARKER);
}

export function extractRimeforgeFreeModelLimitResetTime(
	text: string,
): string | undefined {
	const message = text.toLowerCase();
	const resetStart = message.indexOf(RIMEFORGE_FREE_MODEL_LIMIT_RETRY_MARKER);
	if (resetStart === -1) {
		return undefined;
	}

	const resetTime = message
		.slice(resetStart + RIMEFORGE_FREE_MODEL_LIMIT_RETRY_MARKER.length)
		.trim();
	return resetTime || undefined;
}
