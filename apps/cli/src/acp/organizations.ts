// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import type { SessionConfigOption } from "@agentclientprotocol/sdk";
import {
	type RimeforgeAccountOrganization,
	RimeforgeAccountService,
	getPersistedProviderApiKey,
	type ProviderSettingsManager,
	RuntimeOAuthTokenManager,
} from "@rimeforge/core";
import { getRimeforgeEnvironmentConfig } from "@rimeforge/shared";

export const PERSONAL_ACCOUNT_VALUE = "personal";

export const ORGANIZATION_CONFIG_ID = "organization";

export function usesRimeforgeAccount(providerId: string): boolean {
	return providerId === "rimeforge" || providerId === "rimeforge-pass";
}

export interface AcpOrganizationState {
	organizations: RimeforgeAccountOrganization[];
	/** Active organization id, or null when the personal account is active. */
	activeOrganizationId: string | null;
}

interface RimeforgeAccountInput {
	apiKey: string;
	providerSettingsManager: ProviderSettingsManager;
}

// Rimeforge access tokens expire between runs, so account requests resolve
// through the refresh-aware OAuth manager. A single shared instance keeps
// refreshes single-flight; the refresh token is single-use, so parallel
// refreshes would invalidate each other.
let oauthTokenManager: RuntimeOAuthTokenManager | undefined;

function createAccountService(input: RimeforgeAccountInput): RimeforgeAccountService {
	const { providerSettingsManager } = input;
	const settings = providerSettingsManager.getProviderSettings("rimeforge");
	return new RimeforgeAccountService({
		apiBaseUrl:
			settings?.baseUrl?.trim() || getRimeforgeEnvironmentConfig().apiBaseUrl,
		getAuthToken: async () => {
			try {
				oauthTokenManager ??= new RuntimeOAuthTokenManager({
					providerSettingsManager,
				});
				const resolution = await oauthTokenManager.resolveProviderApiKey({
					providerId: "rimeforge",
				});
				if (resolution?.apiKey) {
					return resolution.apiKey;
				}
			} catch {
				// Fall back to the persisted token; the account request surfaces
				// the auth failure to the caller.
			}
			return (
				getPersistedProviderApiKey(
					"rimeforge",
					providerSettingsManager.getProviderSettings("rimeforge"),
				) ||
				input.apiKey ||
				undefined
			);
		},
	});
}

export async function fetchRimeforgeOrganizations(
	input: RimeforgeAccountInput,
): Promise<AcpOrganizationState | undefined> {
	try {
		const service = createAccountService(input);
		const organizations = await service.fetchUserOrganizations();
		if (organizations.length === 0) {
			return undefined;
		}
		return {
			organizations,
			activeOrganizationId:
				organizations.find((org) => org.active)?.organizationId ?? null,
		};
	} catch {
		return undefined;
	}
}

export function buildOrganizationConfigOption(
	state: AcpOrganizationState,
): SessionConfigOption {
	return {
		type: "select",
		id: ORGANIZATION_CONFIG_ID,
		name: "Account",
		description:
			"The Rimeforge account usage is billed to — your personal account or an organization",
		category: "_account",
		currentValue: state.activeOrganizationId ?? PERSONAL_ACCOUNT_VALUE,
		options: [
			{ value: PERSONAL_ACCOUNT_VALUE, name: "Personal" },
			...state.organizations.map((org) => ({
				value: org.organizationId,
				name: org.name,
			})),
		],
	};
}

export async function switchRimeforgeOrganization(
	input: RimeforgeAccountInput & { organizationId: string | null },
): Promise<void> {
	const service = createAccountService(input);
	await service.switchAccount(input.organizationId);
	await persistActiveOrganization(input.providerSettingsManager, service);
}

// Re-persist the active organization so headless runs and the hub daemon
// attribute telemetry to the right account. Best-effort: the switch itself
// already succeeded server-side.
async function persistActiveOrganization(
	manager: ProviderSettingsManager,
	service: RimeforgeAccountService,
): Promise<void> {
	try {
		const organizations = await service.fetchUserOrganizations();
		const active = organizations.find((org) => org.active) ?? null;
		const persisted = manager.getProviderSettings("rimeforge");
		if (!persisted) {
			return;
		}
		manager.saveProviderSettings(
			{
				...persisted,
				auth: {
					...persisted.auth,
					organizationId: active?.organizationId,
					organizationName: active?.name,
					memberId: active?.memberId,
				},
			},
			{ setLastUsed: false },
		);
	} catch {
		// Ignore; see above.
	}
}

export function getAcpOrgSubscriptionMessage(): string {
	return [
		"Organization accounts cannot use RimeforgePass subscriptions.",
		'Switch the "Account" session option to Personal to keep using RimeforgePass,',
		'or switch the "Provider" option to Rimeforge to bill your organization.',
	].join(" ");
}
