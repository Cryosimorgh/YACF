import { describe, expect, it } from "vitest";
import {
	formatCliErrorMessage,
	getCliRimeforgeFreeModelLimitMessage,
	getCliRimeforgePassLimitMessage,
	getCliNotSubscribedMessage,
	getRimeforgeOrgIndividualInferenceSubscriptionMessage,
	getRimeforgePassLimitDetailMessage,
	isRimeforgeFreeModelLimitErrorMessage,
	isRimeforgeFreePromotionEndedErrorMessage,
	isRimeforgeOrgIndividualInferenceSubscriptionErrorMessage,
	isRimeforgePassLimitErrorMessage,
	isRimeforgePassSubscriptionError,
} from "./rimeforge-pass-errors";

describe("rimeforge-pass-errors", () => {
	it("recognizes both raw and formatted RimeforgePass subscription messages", () => {
		expect(
			isRimeforgePassSubscriptionError(
				"the user is not subscribed to required model plan",
			),
		).toBe(true);

		const sdkFormatted =
			"No access to RimeforgePass subscription models yet. Subscribe to RimeforgePass, the low cost open weights model coding plan: https://app.rimeforge.bot/dashboard/subscription?personal=true";
		const formatted = getCliNotSubscribedMessage();
		expect(isRimeforgePassSubscriptionError(sdkFormatted)).toBe(true);
		expect(isRimeforgePassSubscriptionError(formatted)).toBe(true);
		expect(formatCliErrorMessage(new Error(sdkFormatted))).toBe(formatted);
		expect(formatCliErrorMessage(new Error(formatted))).toBe(formatted);
	});

	it("recognizes and formats organization account individual subscription errors", () => {
		const raw =
			"403 Error 403: organization accounts cannot use individual model inference subscriptions";
		const formatted = getRimeforgeOrgIndividualInferenceSubscriptionMessage();

		expect(isRimeforgeOrgIndividualInferenceSubscriptionErrorMessage(raw)).toBe(
			true,
		);
		expect(
			isRimeforgeOrgIndividualInferenceSubscriptionErrorMessage(
				new Error(formatted),
			),
		).toBe(true);
		expect(formatCliErrorMessage(new Error(raw))).toBe(formatted);
		expect(formatCliErrorMessage(new Error(raw))).not.toContain(
			"deepseek-v4-flash",
		);
	});

	it("recognizes and formats RimeforgePass period limit errors with usage-billing guidance", () => {
		const raw =
			"Error: You have reached your 5-hour Rimeforgepass limit. The limit resets in 5h, please try again later.";
		const detail =
			"You have reached your 5-hour Rimeforgepass limit. The limit resets in 5h, please try again later.";

		expect(isRimeforgePassLimitErrorMessage(raw)).toBe(true);
		expect(isRimeforgePassLimitErrorMessage(new Error(raw))).toBe(true);
		expect(getRimeforgePassLimitDetailMessage(raw)).toBe(detail);
		expect(formatCliErrorMessage(new Error(raw))).toBe(
			getCliRimeforgePassLimitMessage(raw),
		);
		expect(formatCliErrorMessage(new Error(raw))).toContain(
			"Switch to Rimeforge usage-based billing",
		);
		expect(formatCliErrorMessage(new Error(raw))).toContain("--provider rimeforge");
	});

	it("recognizes and formats daily free model limits without usage-billing guidance", () => {
		const raw =
			"Error: Error 429: Daily free limit reached on model deepseek/deepseek-v4-flash. Try again in 23h 59m";

		expect(isRimeforgeFreeModelLimitErrorMessage(raw)).toBe(true);
		expect(isRimeforgeFreeModelLimitErrorMessage(new Error(raw))).toBe(true);
		expect(formatCliErrorMessage(new Error(raw))).toBe(
			getCliRimeforgeFreeModelLimitMessage(raw),
		);
		expect(formatCliErrorMessage(new Error(raw))).not.toContain("Error 429");
		expect(formatCliErrorMessage(new Error(raw))).toContain(
			"Try again in 23h 59m",
		);
		expect(formatCliErrorMessage(new Error(raw))).toContain(
			"select another model",
		);
		expect(formatCliErrorMessage(new Error(raw))).not.toContain(
			"usage-based billing",
		);
		expect(
			isRimeforgeFreeModelLimitErrorMessage(getCliRimeforgeFreeModelLimitMessage(raw)),
		).toBe(true);
	});

	it("formats model-not-found errors for removed free models", () => {
		const raw = new Error("Error 404: model not found");

		expect(
			formatCliErrorMessage(raw, { modelId: "rimeforge-free/retired-model" }),
		).toContain("Free model promotion ended");
		expect(
			isRimeforgeFreePromotionEndedErrorMessage(
				formatCliErrorMessage(raw, { modelId: "rimeforge-free/retired-model" }),
			),
		).toBe(true);
		expect(
			formatCliErrorMessage(raw, { modelId: "vendor/retired-model" }),
		).toBe(raw.message);
	});
});
