import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	RIMEFORGE_ENVIRONMENT_ENV,
	RIMEFORGE_ENVIRONMENT_OVERRIDE_ENV,
	RIMEFORGE_ENVIRONMENTS,
	DEFAULT_RIMEFORGE_ENVIRONMENT,
	getRimeforgeEnvironmentConfig,
	resolveRimeforgeAppUrl,
	resolveRimeforgeEnvironment,
} from "./rimeforge-environment";

const ENV_KEYS = [
	RIMEFORGE_ENVIRONMENT_ENV,
	RIMEFORGE_ENVIRONMENT_OVERRIDE_ENV,
	"RIMEFORGE_API_BASE_URL",
] as const;

const originalEnvValues = Object.fromEntries(
	ENV_KEYS.map((key) => [key, process.env[key]]),
);

beforeEach(() => {
	vi.unstubAllGlobals();
	for (const key of ENV_KEYS) {
		delete process.env[key];
	}
});

afterEach(() => {
	vi.unstubAllGlobals();
	for (const key of ENV_KEYS) {
		const value = originalEnvValues[key];
		if (typeof value === "string") {
			process.env[key] = value;
		} else {
			delete process.env[key];
		}
	}
});

describe("resolveRimeforgeEnvironment", () => {
	it("defaults to production when no env var is set", () => {
		expect(resolveRimeforgeEnvironment()).toBe(DEFAULT_RIMEFORGE_ENVIRONMENT);
	});

	it("reads RIMEFORGE_ENVIRONMENT from process.env", () => {
		process.env[RIMEFORGE_ENVIRONMENT_ENV] = "staging";
		expect(resolveRimeforgeEnvironment()).toBe("staging");

		process.env[RIMEFORGE_ENVIRONMENT_ENV] = "local";
		expect(resolveRimeforgeEnvironment()).toBe("local");
	});

	it("prefers RIMEFORGE_ENVIRONMENT_OVERRIDE over RIMEFORGE_ENVIRONMENT", () => {
		process.env[RIMEFORGE_ENVIRONMENT_OVERRIDE_ENV] = "local";
		process.env[RIMEFORGE_ENVIRONMENT_ENV] = "staging";

		expect(resolveRimeforgeEnvironment()).toBe("local");
	});

	it("normalizes case and surrounding whitespace", () => {
		process.env[RIMEFORGE_ENVIRONMENT_ENV] = "  STAGING  ";

		expect(resolveRimeforgeEnvironment()).toBe("staging");
	});

	it("ignores unknown values and falls through to the next source", () => {
		process.env[RIMEFORGE_ENVIRONMENT_OVERRIDE_ENV] = "qa";
		process.env[RIMEFORGE_ENVIRONMENT_ENV] = "staging";
		expect(resolveRimeforgeEnvironment()).toBe("staging");

		delete process.env[RIMEFORGE_ENVIRONMENT_OVERRIDE_ENV];
		process.env[RIMEFORGE_ENVIRONMENT_ENV] = "qa";
		expect(resolveRimeforgeEnvironment()).toBe(DEFAULT_RIMEFORGE_ENVIRONMENT);
	});

	it("defaults to production when process is unavailable", () => {
		vi.stubGlobal("process", undefined);

		expect(resolveRimeforgeEnvironment()).toBe(DEFAULT_RIMEFORGE_ENVIRONMENT);
	});
});

describe("getRimeforgeEnvironmentConfig", () => {
	it("returns the config for an explicit environment", () => {
		expect(getRimeforgeEnvironmentConfig("staging")).toBe(
			RIMEFORGE_ENVIRONMENTS.staging,
		);
		expect(getRimeforgeEnvironmentConfig("local")).toBe(RIMEFORGE_ENVIRONMENTS.local);
		expect(getRimeforgeEnvironmentConfig("production")).toBe(
			RIMEFORGE_ENVIRONMENTS.production,
		);
	});

	it("falls back to production by default", () => {
		expect(getRimeforgeEnvironmentConfig()).toBe(RIMEFORGE_ENVIRONMENTS.production);
	});

	it("uses the resolved process.env environment when no explicit environment is provided", () => {
		process.env[RIMEFORGE_ENVIRONMENT_ENV] = "staging";

		expect(getRimeforgeEnvironmentConfig()).toBe(RIMEFORGE_ENVIRONMENTS.staging);
	});

	it("applies RIMEFORGE_API_BASE_URL without mutating the catalog config", () => {
		process.env.RIMEFORGE_API_BASE_URL = "http://127.0.0.1:3000";

		expect(getRimeforgeEnvironmentConfig("local")).toEqual({
			...RIMEFORGE_ENVIRONMENTS.local,
			apiBaseUrl: "http://127.0.0.1:3000",
			mcpBaseUrl: "http://127.0.0.1:3000/v1/mcp",
		});
		expect(RIMEFORGE_ENVIRONMENTS.local.apiBaseUrl).toBe("http://localhost:7777");
	});

	it("defaults to production when process is unavailable", () => {
		vi.stubGlobal("process", undefined);

		expect(getRimeforgeEnvironmentConfig()).toBe(RIMEFORGE_ENVIRONMENTS.production);
	});
});

describe("resolveRimeforgeAppUrl", () => {
	const app = "https://app.rimeforge.bot";

	it("resolves a path and its query string on the app", () => {
		expect(resolveRimeforgeAppUrl("/dashboard/account?tab=privacy", app)).toBe(
			"https://app.rimeforge.bot/dashboard/account?tab=privacy",
		);
	});

	it("returns undefined for a missing path or app URL", () => {
		expect(resolveRimeforgeAppUrl(undefined, app)).toBeUndefined();
		expect(resolveRimeforgeAppUrl("", app)).toBeUndefined();
		expect(resolveRimeforgeAppUrl("/dashboard", undefined)).toBeUndefined();
		expect(resolveRimeforgeAppUrl("/dashboard", "not a url")).toBeUndefined();
	});

	it.each([
		"https://evil.example/dashboard",
		"//evil.example/dashboard",
		"javascript:alert(1)",
		"http://app.rimeforge.bot/dashboard",
	])("rejects %s, which leaves the app's origin", (path) => {
		expect(resolveRimeforgeAppUrl(path, app)).toBeUndefined();
	});
});

describe("RIMEFORGE_ENVIRONMENTS catalog", () => {
	it("exposes an environment field that matches its key", () => {
		for (const [key, config] of Object.entries(RIMEFORGE_ENVIRONMENTS)) {
			expect(config.environment).toBe(key);
		}
	});

	it("populates appBaseUrl, apiBaseUrl, and mcpBaseUrl for every environment", () => {
		for (const config of Object.values(RIMEFORGE_ENVIRONMENTS)) {
			expect(config.appBaseUrl).toMatch(/^https?:\/\//);
			expect(config.apiBaseUrl).toMatch(/^https?:\/\//);
			expect(config.mcpBaseUrl).toMatch(/^https?:\/\//);
		}
	});
});
