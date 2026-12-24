import { describe, expect, it } from "vitest";
import {
	buildFeaturedModelEntries,
	RIMEFORGE_PASS_FREE_SECTION_DESCRIPTION,
	freeTierDescriptionFor,
} from "./rimeforge-model-entries";

const model = (id: string) => ({ id, name: id, description: "", tags: [] });

describe("rimeforge model picker entries", () => {
	it("builds Recommended/Free sections for the rimeforge provider", () => {
		const entries = buildFeaturedModelEntries("rimeforge", {
			recommended: [model("anthropic/claude-sonnet-5")],
			free: [model("deepseek/deepseek-v4-flash")],
			rimeforgePass: [model("rimeforge-pass/glm-5.1")],
		});

		expect(entries).toEqual([
			{
				kind: "model",
				model: model("anthropic/claude-sonnet-5"),
				tier: "recommended",
			},
			{
				kind: "model",
				model: model("deepseek/deepseek-v4-flash"),
				tier: "free",
			},
			{ kind: "browse" },
		]);
	});

	it("builds Subscribed/Free sections for the rimeforge-pass provider", () => {
		const entries = buildFeaturedModelEntries("rimeforge-pass", {
			recommended: [model("anthropic/claude-sonnet-5")],
			free: [model("deepseek/deepseek-v4-flash")],
			rimeforgePass: [model("rimeforge-pass/glm-5.1"), model("rimeforge-pass/kimi-k2.6")],
		});

		expect(entries).toEqual([
			{ kind: "model", model: model("rimeforge-pass/glm-5.1"), tier: "subscribed" },
			{
				kind: "model",
				model: model("rimeforge-pass/kimi-k2.6"),
				tier: "subscribed",
			},
			{
				kind: "model",
				model: model("deepseek/deepseek-v4-flash"),
				tier: "free",
			},
		]);
	});

	it("adds the browse-all escape when the rimeforgePass bucket is empty", () => {
		// The fetch fell back to the bundled list (no pass models); the sections
		// alone would leave a subscriber able to pick only free models.
		const entries = buildFeaturedModelEntries("rimeforge-pass", {
			recommended: [],
			free: [model("deepseek/deepseek-v4-flash")],
			rimeforgePass: [],
		});

		expect(entries).toEqual([
			{
				kind: "model",
				model: model("deepseek/deepseek-v4-flash"),
				tier: "free",
			},
			{ kind: "browse" },
		]);
	});

	it("attaches the quota explainer only to the RimeforgePass picker's free section", () => {
		const data = {
			recommended: [model("anthropic/claude-sonnet-5")],
			free: [model("deepseek/deepseek-v4-flash")],
			rimeforgePass: [model("rimeforge-pass/glm-5.1")],
		};

		expect(
			freeTierDescriptionFor(buildFeaturedModelEntries("rimeforge-pass", data)),
		).toBe(RIMEFORGE_PASS_FREE_SECTION_DESCRIPTION);
		expect(
			freeTierDescriptionFor(buildFeaturedModelEntries("rimeforge", data)),
		).toBe(undefined);
	});
});
