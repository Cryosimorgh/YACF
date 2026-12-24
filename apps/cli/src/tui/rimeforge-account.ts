// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import {
	type RimeforgeAccountBalance,
	type RimeforgeAccountOrganization,
	type RimeforgeAccountOrganizationBalance,
	RimeforgeAccountService,
	type RimeforgeAccountUser,
	type RimeforgeSubscriptionPlan,
	formatProviderOAuthApiKey,
	getPersistedProviderApiKey,
	getProviderOAuthCredentialsFromSettings,
	getValidRimeforgeCredentials,
	type ProviderSettings,
	ProviderSettingsManager,
	persistRimeforgeAccountTelemetryIdentity,
	resolveRimeforgeAccountTelemetryIdentity,
	saveLocalProviderOAuthCredentials,
	type UserCurrentPlan,
} from "@rimeforge/core";
import { getRimeforgeEnvironmentConfig, resolveRimeforgeAppUrl } from "@rimeforge/shared";
import { formatCreditBalance, normalizeCreditBalance } from "../utils/output";
import { identifyTelemetryAccount } from "../utils/telemetry";
import type { Config } from "../utils/types";

export const RIMEFORGE_CREDITS_DASHBOARD_URL =
	"https://app.rimeforge.bot/dashboard/account?tab=credits";

type RimeforgeAccountConfig = Pick<Config, "apiKey" | "logger" | "providerId">;

const RIMEFORGE_PASS_PROVIDER_ID = "rimeforge-pass";

export interface RimeforgeAccountSnapshot {
	user: RimeforgeAccountUser;
	balance: RimeforgeAccountBalance;
	organizationBalance: RimeforgeAccountOrganizationBalance | null;
	organizations: RimeforgeAccountOrganization[];
	activeOrganization: RimeforgeAccountOrganization | null;
	displayedBalance: number;
	privacySettingsUrl?: string;
}

export function formatRimeforgeCredits(value: number): string {
	return formatCreditBalance(normalizeCreditBalance(value));
}

// FIXME: These message checks are temporary until structured error types are
// passed through to the CLI instead of plain error strings.
export function isRimeforgeAccountAuthErrorMessage(message: string): boolean {
	const normalized = message.trim().toLowerCase();
	return (
		normalized === "no rimeforge account auth token found" ||
		normalized.includes("requires re-authentication")
	);
}

export function isRimeforgeAccountCreditsErrorMessage(message: string): boolean {
	const normalized = message.trim().toLowerCase();
	// The Rimeforge API's 402 response carries `code: "insufficient_credits"` and
	// the message "Not enough credits available". Depending on how much of the
	// payload survives error extraction, the CLI may see the raw JSON blob or
	// just the human-readable message, so match both. The
	// "insufficient balance" pair is an older backend phrasing kept for safety.
	return (
		normalized.includes("insufficient_credits") ||
		normalized.includes("not enough credits") ||
		(normalized.includes("insufficient balance") &&
			normalized.includes("rimeforge credits balance"))
	);
}

function resolveAccountApiBaseUrl(input: {
	rimeforgeApiBaseUrl?: string;
	rimeforgeProviderSettings?: ProviderSettings;
}): string {
	const settingsBaseUrl = input.rimeforgeProviderSettings?.baseUrl?.trim();
	if (settingsBaseUrl) {
		return settingsBaseUrl;
	}
	const configuredBaseUrl = input.rimeforgeApiBaseUrl?.trim();
	if (configuredBaseUrl) {
		return configuredBaseUrl;
	}
	return getRimeforgeEnvironmentConfig().apiBaseUrl;
}

function resolveRimeforgeAccountAuthToken(input: {
	config: RimeforgeAccountConfig;
	rimeforgeProviderSettings?: ProviderSettings;
}): string | undefined {
	const configApiKey =
		input.config.providerId === "rimeforge" ? input.config.apiKey.trim() : "";
	return (
		getPersistedProviderApiKey("rimeforge", input.rimeforgeProviderSettings) ||
		configApiKey ||
		undefined
	);
}

async function resolveValidRimeforgeAccountAuthToken(input: {
	config: RimeforgeAccountConfig;
	rimeforgeProviderSettings?: ProviderSettings;
	manager: ProviderSettingsManager;
	apiBaseUrl: string;
}): Promise<string | undefined> {
	const settings = input.rimeforgeProviderSettings;
	const credentials = settings
		? getProviderOAuthCredentialsFromSettings("rimeforge", settings)
		: null;
	if (settings && credentials) {
		const nextCredentials = await getValidRimeforgeCredentials(credentials, {
			apiBaseUrl: input.apiBaseUrl,
		});
		if (!nextCredentials) {
			throw new Error(
				"Rimeforge account requires re-authentication. Run rimeforge auth rimeforge.",
			);
		}
		const nextAccessToken = formatProviderOAuthApiKey("rimeforge", nextCredentials);
		if (nextCredentials !== credentials) {
			saveLocalProviderOAuthCredentials(
				input.manager,
				"rimeforge",
				settings,
				nextCredentials,
				{ setLastUsed: false },
			);
		}
		return nextAccessToken;
	}
	return resolveRimeforgeAccountAuthToken({
		config: input.config,
		rimeforgeProviderSettings: settings,
	});
}

export async function createRimeforgeAccountService(input: {
	config: RimeforgeAccountConfig;
	rimeforgeApiBaseUrl?: string;
	rimeforgeProviderSettings?: ProviderSettings;
	providerSettingsManager?: ProviderSettingsManager;
}): Promise<RimeforgeAccountService | undefined> {
	const manager =
		input.providerSettingsManager ?? new ProviderSettingsManager();
	const settings =
		manager.getProviderSettings("rimeforge") ?? input.rimeforgeProviderSettings;
	const apiBaseUrl = resolveAccountApiBaseUrl({
		rimeforgeApiBaseUrl: input.rimeforgeApiBaseUrl,
		rimeforgeProviderSettings: settings,
	});
	const authToken = await resolveValidRimeforgeAccountAuthToken({
		config: input.config,
		rimeforgeProviderSettings: settings,
		manager,
		apiBaseUrl,
	});
	if (!authToken) {
		return undefined;
	}
	return new RimeforgeAccountService({
		apiBaseUrl,
		getAuthToken: async () => authToken,
	});
}

export async function loadRimeforgeAccountSnapshot(input: {
	config: RimeforgeAccountConfig;
	rimeforgeApiBaseUrl?: string;
	rimeforgeProviderSettings?: ProviderSettings;
}): Promise<RimeforgeAccountSnapshot> {
	const service = await createRimeforgeAccountService(input);
	if (!service) {
		throw new Error("No Rimeforge account auth token found");
	}

	const user = await service.fetchMe();
	const organizations = user.organizations ?? [];
	const activeOrganization =
		organizations.find((organization) => organization.active) ?? null;
	const [balance, organizationBalance] = await Promise.all([
		service.fetchBalance(user.id),
		activeOrganization
			? service.fetchOrganizationBalance(activeOrganization.organizationId)
			: Promise.resolve(null),
	]);
	const displayedBalance = activeOrganization
		? (organizationBalance?.balance ?? balance.balance)
		: balance.balance;
	const accountContext = resolveRimeforgeAccountTelemetryIdentity(user);
	identifyTelemetryAccount(accountContext, input.config.logger);
	persistRimeforgeAccountTelemetryIdentity(
		new ProviderSettingsManager(),
		accountContext,
	);

	return {
		user,
		balance,
		organizationBalance,
		organizations,
		activeOrganization,
		displayedBalance,
		privacySettingsUrl: resolveRimeforgeAppUrl(
			user.dataPrivacyPath,
			getRimeforgeEnvironmentConfig().appBaseUrl,
		),
	};
}

export async function switchRimeforgeAccount(input: {
	config: RimeforgeAccountConfig;
	organizationId?: string | null;
	rimeforgeApiBaseUrl?: string;
	rimeforgeProviderSettings?: ProviderSettings;
}): Promise<void> {
	const service = await createRimeforgeAccountService(input);
	if (!service) {
		throw new Error("No Rimeforge account auth token found");
	}
	await service.switchAccount(input.organizationId);
}

export async function loadIndividualSubscriptionPlans(input: {
	config: RimeforgeAccountConfig;
	rimeforgeApiBaseUrl?: string;
	rimeforgeProviderSettings?: ProviderSettings;
}): Promise<RimeforgeSubscriptionPlan[]> {
	const service = await createRimeforgeAccountService(input);
	if (!service) {
		throw new Error("No Rimeforge account auth token found");
	}
	return service.fetchAvailableSubscriptionPlans({ type: "individual" });
}

export async function loadCurrentUserPlan(input: {
	config: RimeforgeAccountConfig;
	rimeforgeApiBaseUrl?: string;
	rimeforgeProviderSettings?: ProviderSettings;
}): Promise<UserCurrentPlan | undefined> {
	const service = await createRimeforgeAccountService(input);
	if (!service) {
		throw new Error("No Rimeforge account auth token found");
	}
	return service.fetchCurrentUserPlan();
}

export async function loadCurrentUserPlanFromProviderSettings(input: {
	providerSettingsManager: ProviderSettingsManager;
	rimeforgeApiBaseUrl?: string;
}): Promise<UserCurrentPlan | undefined> {
	const service = await createRimeforgeAccountService({
		config: { apiKey: "", logger: undefined, providerId: "rimeforge" },
		rimeforgeApiBaseUrl: input.rimeforgeApiBaseUrl,
		providerSettingsManager: input.providerSettingsManager,
	});
	if (!service) {
		throw new Error("No Rimeforge account auth token found");
	}
	return service.fetchCurrentUserPlan();
}

export async function loadIndividualSubscriptionPlansFromProviderSettings(input: {
	providerSettingsManager: ProviderSettingsManager;
	rimeforgeApiBaseUrl?: string;
}): Promise<RimeforgeSubscriptionPlan[]> {
	const service = await createRimeforgeAccountService({
		config: { apiKey: "", logger: undefined, providerId: "rimeforge" },
		rimeforgeApiBaseUrl: input.rimeforgeApiBaseUrl,
		providerSettingsManager: input.providerSettingsManager,
	});
	if (!service) {
		throw new Error("No Rimeforge account auth token found");
	}
	return service.fetchAvailableSubscriptionPlans({ type: "individual" });
}

async function onChangeToRimeforgePass(config: RimeforgeAccountConfig) {
	try {
		await switchRimeforgeAccount({
			config: config,
			organizationId: null,
		});
	} catch (error) {
		config.logger?.debug("Failed to switch RimeforgePass to personal account", {
			error,
		});
	}
}

export async function onProviderChange(input: {
	config: RimeforgeAccountConfig;
	providerId: string;
}): Promise<void> {
	if (input.providerId === RIMEFORGE_PASS_PROVIDER_ID) {
		return onChangeToRimeforgePass(input.config);
	}

	return;
}
