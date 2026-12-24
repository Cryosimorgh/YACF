import { describe, expect, it } from "vitest";
import { isRimeforgePassLimitMessage } from "../index.browser";
import {
	extractRimeforgeFreeModelLimitResetTime,
	extractRimeforgePassLimitMessage,
	isRimeforgeFreeModelLimitMessage,
} from "./errors";

describe("isRimeforgePassLimitMessage", () => {
	it("matches the RimeforgePass weekly limit message", () => {
		const message =
			"You have reached your weekly Rimeforgepass limit. The limit resets in 7d, please try again later.";
		expect(isRimeforgePassLimitMessage(message)).toBe(true);
	});

	it("matches the 5-hour RimeforgePass limit message", () => {
		const message =
			"You have reached your 5-hour Rimeforgepass limit. The limit resets in 5h, please try again later.";
		expect(isRimeforgePassLimitMessage(message)).toBe(true);
	});

	it("handles tab-heavy non-matches without regex backtracking", () => {
		expect(
			isRimeforgePassLimitMessage(`You have reached your\t${"\t".repeat(10_000)}`),
		).toBe(false);
		expect(
			isRimeforgePassLimitMessage(`You have reached your\t-${"\t".repeat(10_000)}`),
		).toBe(false);
		expect(
			isRimeforgePassLimitMessage(
				`You have reached your\t-\tRimeforgepass limit.The limit resets in\t${"\t".repeat(10_000)}`,
			),
		).toBe(false);
	});
});

describe("extractRimeforgePassLimitMessage", () => {
	it("extracts the RimeforgePass weekly limit message", () => {
		const message =
			"You have reached your weekly Rimeforgepass limit. The limit resets in 7d, please try again later.";

		const extracted = extractRimeforgePassLimitMessage(`Error: ${message}`);
		expect(extracted).toBe(message);
	});

	it("extracts the 5-hour RimeforgePass limit message", () => {
		const message =
			"You have reached your 5-hour Rimeforgepass limit. The limit resets in 5h, please try again later.";

		const extracted = extractRimeforgePassLimitMessage(`Error: ${message}`);
		expect(extracted).toBe(message);
	});
});

describe("Rimeforge free model limit messages", () => {
	const message =
		"Daily free limit reached on model deepseek/deepseek-v4-flash. Try again in 23h 59m";

	it("detects the message in an HTTP error", () => {
		const error = `Error: Error 429: ${message}`;
		expect(isRimeforgeFreeModelLimitMessage(error)).toBe(true);
		expect(extractRimeforgeFreeModelLimitResetTime(error)).toBe("23h 59m");
	});

	it("does not match unrelated daily limits", () => {
		expect(
			isRimeforgeFreeModelLimitMessage(
				"Your daily spend limit has been reached. Try again in 23h 59m",
			),
		).toBe(false);
	});
});
