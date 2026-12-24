import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	applyYacfReasoningStyle,
	normalizeYacfReasoningEffort,
	normalizeYacfReasoningStyle,
	readYacfProfiles,
	resolveYacfProfilesPath,
	sanitizeYacfProfiles,
	validateDiscoveryEndpoint,
	validateYacfProfile,
	writeYacfProfiles,
	yacfReasoningPatch,
} from "./yacf-profiles";

const validateProfile = validateYacfProfile;

let dataDir: string;

beforeEach(() => {
	dataDir = mkdtempSync(join(tmpdir(), "rimeforge-yacf-profiles-"));
	// resolveRimeforgeDataDir() honors RIMEFORGE_DATA_DIR on every call.
	process.env.RIMEFORGE_DATA_DIR = dataDir;
});

afterEach(() => {
	delete process.env.RIMEFORGE_DATA_DIR;
	rmSync(dataDir, { recursive: true, force: true });
});

const validFields = {
	id: "my-server",
	name: "My Server",
	baseUrl: "https://api.example.com/v1",
	modelId: "model-x",
	contextWindow: 128_000,
	maxTokens: 8_192,
	supportsVision: false,
};

describe("reasoning style/effort normalization", () => {
	it("normalizes effort values and rejects the rest", () => {
		expect(normalizeYacfReasoningEffort(undefined)).toBe("default");
		expect(normalizeYacfReasoningEffort("default")).toBe("default");
		expect(normalizeYacfReasoningEffort("xhigh")).toBe("xhigh");
		expect(() => normalizeYacfReasoningEffort("ultra")).toThrow();
	});

	it("normalizes style values, treating empty as native", () => {
		expect(normalizeYacfReasoningStyle(undefined)).toBe("native");
		expect(normalizeYacfReasoningStyle("symbolic")).toBe("symbolic");
		expect(() => normalizeYacfReasoningStyle("verbose")).toThrow();
	});

	it("yacfReasoningPatch omits default and disables for none", () => {
		expect(yacfReasoningPatch()).toBeNull();
		expect(yacfReasoningPatch("default")).toBeNull();
		expect(yacfReasoningPatch("none")).toEqual({ enabled: false });
		expect(yacfReasoningPatch("high")).toEqual({
			enabled: true,
			effort: "high",
		});
	});

	it("native style leaves the prompt untouched; others append instructions", () => {
		expect(applyYacfReasoningStyle("base", "native")).toBe("base");
		const styled = applyYacfReasoningStyle("base", "compact");
		expect(styled.startsWith("base")).toBe(true);
		expect(styled).toContain("Reasoning efficiency");
	});
});

describe("validateDiscoveryEndpoint", () => {
	it("strips trailing slashes and accepts http(s)", () => {
		expect(validateDiscoveryEndpoint("https://api.example.com/v1///")).toBe(
			"https://api.example.com/v1",
		);
	});

	it.each([
		["ftp://api.example.com", "protocol"],
		["https://user:pass@api.example.com", "credentials"],
		["https://api.example.com/?x=1", "query"],
		["https://api.example.com/#f", "fragment"],
		["not a url", "parse"],
	])("rejects %s", (input) => {
		expect(() => validateDiscoveryEndpoint(input)).toThrow();
	});
});

describe("validateYacfProfile", () => {
	it("fills in normalized enum defaults", () => {
		const profile = validateProfile({ ...validFields }, "sk-test");
		expect(profile.reasoningEffort).toBe("default");
		expect(profile.reasoningStyle).toBe("native");
		expect(profile.apiKey).toBe("sk-test");
	});

	it("requires a key unless reusing the same server's saved key", () => {
		const stored = { ...validateProfile(validFields, "sk-old"), id: "a" };
		// Same base URL → saved key is kept.
		expect(validateProfile(validFields, undefined, stored).apiKey).toBe(
			"sk-old",
		);
		// Different base URL → saved key is not carried over.
		const moved = { ...validFields, baseUrl: "https://other.example.com" };
		expect(() => validateProfile(moved, undefined, stored)).toThrow(
			/Enter this server's API key/,
		);
	});

	it("enforces the context-window / max-tokens relationship", () => {
		expect(() =>
			validateProfile(
				{ ...validFields, contextWindow: 512 },
				"sk",
			),
		).toThrow();
		expect(() =>
			validateProfile(
				{ ...validFields, contextWindow: 1024, maxTokens: 513 },
				"sk",
			),
		).toThrow();
	});
});

describe("sanitizeYacfProfiles", () => {
	it("drops malformed entries and normalizes enums", () => {
		const clean = sanitizeYacfProfiles({
			profiles: {
				ok: { ...validFields, apiKey: "sk", reasoningEffort: "high" },
				missingName: { ...validFields, name: "  ", apiKey: "sk" },
				badWindow: {
					...validFields,
					contextWindow: 10,
					apiKey: "sk",
				},
				badEnum: {
					...validFields,
					apiKey: "sk",
					reasoningEffort: "turbo",
					reasoningStyle: "chatty",
				},
				notAnObject: 42,
			},
		});
		expect(Object.keys(clean.profiles).sort()).toEqual(["badEnum", "ok"]);
		expect(clean.profiles.ok.reasoningEffort).toBe("high");
		// Unrecognized enums fall back to defaults instead of dropping the row.
		expect(clean.profiles.badEnum.reasoningEffort).toBe("default");
		expect(clean.profiles.badEnum.reasoningStyle).toBe("native");
	});

	it("returns an empty store for anything that is not a profiles file", () => {
		expect(sanitizeYacfProfiles(null)).toEqual({
			version: 1,
			profiles: {},
		});
		expect(sanitizeYacfProfiles({ profiles: [1, 2, 3] })).toEqual({
			version: 1,
			profiles: {},
		});
	});
});

describe("yacf-profiles JSON store", () => {
	it("returns an empty store when the file is missing", () => {
		expect(readYacfProfiles()).toEqual({ version: 1, profiles: {} });
	});

	it("round-trips profiles through yacf-profiles.json", () => {
		const profile = validateYacfProfile(validFields, "sk-roundtrip");
		const saved = writeYacfProfiles({
			version: 1,
			profiles: { [profile.id]: profile },
		});
		expect(resolveYacfProfilesPath().endsWith("yacf-profiles.json")).toBe(
			true,
		);
		expect(
			JSON.parse(
				readFileSync(resolveYacfProfilesPath(), "utf8"),
			).profiles[profile.id].apiKey,
		).toBe("sk-roundtrip");
		expect(readYacfProfiles().profiles[profile.id].reasoningEffort).toBe(
			"default",
		);
		expect(saved.version).toBe(1);
	});
});
