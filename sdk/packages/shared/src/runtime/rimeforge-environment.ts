// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
export const RIMEFORGE_ENVIRONMENT_ENV = "RIMEFORGE_ENVIRONMENT";
export const RIMEFORGE_ENVIRONMENT_OVERRIDE_ENV = "RIMEFORGE_ENVIRONMENT_OVERRIDE";

export type RimeforgeEnvironment = "production" | "staging" | "local";

export interface RimeforgeEnvironmentConfig {
	readonly environment: RimeforgeEnvironment;
	readonly appBaseUrl: string;
	readonly apiBaseUrl: string;
	readonly mcpBaseUrl: string;
	readonly workOsClientId: string;
}

export const RIMEFORGE_ENVIRONMENTS: Readonly<
	Record<RimeforgeEnvironment, RimeforgeEnvironmentConfig>
> = {
	production: {
		environment: "production",
		appBaseUrl: "https://app.rimeforge.bot",
		apiBaseUrl: "https://api.rimeforge.bot",
		mcpBaseUrl: "https://api.rimeforge.bot/v1/mcp",
		workOsClientId: "client_01K3A541FN8TA3EPPHTD2325AR",
	},
	staging: {
		environment: "staging",
		appBaseUrl: "https://staging-app.rimeforge.bot",
		apiBaseUrl: "https://core-api.staging.int.rimeforge.bot",
		mcpBaseUrl: "https://core-api.staging.int.rimeforge.bot/v1/mcp",
		workOsClientId: "client_01K3A5415VF6QBQBG3XYCW91G6",
	},
	local: {
		environment: "local",
		appBaseUrl: "http://localhost:3000",
		apiBaseUrl: "http://localhost:7777",
		mcpBaseUrl: "http://localhost:7777/v1/mcp",
		workOsClientId: "client_01K6XQAY7JK6T5HXVSZW2S5VYK",
	},
};

export const DEFAULT_RIMEFORGE_ENVIRONMENT: RimeforgeEnvironment = "production";

export interface ResolveRimeforgeEnvironmentOptions {
	env?: Partial<NodeJS.ProcessEnv>;
}

function normalizeRimeforgeEnvironment(
	value: string | undefined,
): RimeforgeEnvironment | undefined {
	const normalized = value?.trim().toLowerCase();
	if (
		normalized === "production" ||
		normalized === "staging" ||
		normalized === "local"
	) {
		return normalized;
	}
	return undefined;
}

function readProcessEnv(): NodeJS.ProcessEnv {
	// `process` may be absent in browser-style runtimes (this module ships
	// from the browser entry of `@rimeforge/shared`). Treat its absence as "no
	// env vars set" so callers always get a deterministic default.
	if (typeof process === "undefined" || !process?.env) {
		return {};
	}
	return process.env;
}

export function resolveRimeforgeEnvironment(): RimeforgeEnvironment {
	const env = readProcessEnv();
	return (
		normalizeRimeforgeEnvironment(env[RIMEFORGE_ENVIRONMENT_OVERRIDE_ENV]) ??
		normalizeRimeforgeEnvironment(env[RIMEFORGE_ENVIRONMENT_ENV]) ??
		DEFAULT_RIMEFORGE_ENVIRONMENT
	);
}

function getEnvConfig(env?: RimeforgeEnvironment) {
	if (typeof env === "string") {
		return RIMEFORGE_ENVIRONMENTS[env];
	}
	return RIMEFORGE_ENVIRONMENTS[resolveRimeforgeEnvironment()];
}

function applyConfigOverrides(
	config: RimeforgeEnvironmentConfig,
	env: NodeJS.ProcessEnv,
): RimeforgeEnvironmentConfig {
	if (env.RIMEFORGE_API_BASE_URL) {
		config = {
			...config,
			apiBaseUrl: env.RIMEFORGE_API_BASE_URL,
			mcpBaseUrl: `${env.RIMEFORGE_API_BASE_URL}/v1/mcp`,
		};
	}

	return config;
}

export function getRimeforgeEnvironmentConfig(
	env?: RimeforgeEnvironment,
): RimeforgeEnvironmentConfig {
	const config = getEnvConfig(env);

	return applyConfigOverrides(config, readProcessEnv());
}

/**
 * Resolves a web app path, such as a server-provided
 * `RimeforgeAccountUser.dataPrivacyPath`, against the Rimeforge web app. Returns
 * undefined when either input is missing or the result would leave the app's
 * origin, so a bad path never becomes a link to somewhere else.
 */
export function resolveRimeforgeAppUrl(
	path: string | undefined,
	appBaseUrl: string | undefined,
): string | undefined {
	if (!path || !appBaseUrl) {
		return undefined;
	}
	try {
		const url = new URL(path, appBaseUrl);
		return url.origin === new URL(appBaseUrl).origin ? url.href : undefined;
	} catch {
		return undefined;
	}
}
