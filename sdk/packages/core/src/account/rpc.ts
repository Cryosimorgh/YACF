// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import type {
	RimeforgeAccountActionRequest,
	ProviderActionRequest,
} from "@rimeforge/shared";
import type {
	RimeforgeAccountBalance,
	RimeforgeAccountOrganization,
	RimeforgeAccountOrganizationBalance,
	RimeforgeAccountOrganizationUsageTransaction,
	RimeforgeAccountPaymentTransaction,
	RimeforgeAccountUsageTransaction,
	RimeforgeAccountUser,
	FeaturebaseTokenResponse,
	UserCurrentPlan,
} from "./types";

export interface RimeforgeAccountOperations {
	fetchMe(): Promise<RimeforgeAccountUser>;
	fetchBalance(userId?: string): Promise<RimeforgeAccountBalance>;
	fetchUsageTransactions(
		userId?: string,
	): Promise<RimeforgeAccountUsageTransaction[]>;
	fetchPaymentTransactions(
		userId?: string,
	): Promise<RimeforgeAccountPaymentTransaction[]>;
	fetchUserOrganizations(): Promise<RimeforgeAccountOrganization[]>;
	fetchOrganizationBalance(
		organizationId: string,
	): Promise<RimeforgeAccountOrganizationBalance>;
	fetchOrganizationUsageTransactions(input: {
		organizationId: string;
		memberId?: string;
	}): Promise<RimeforgeAccountOrganizationUsageTransaction[]>;
	switchAccount(organizationId?: string | null): Promise<void>;
	fetchFeaturebaseToken?(): Promise<FeaturebaseTokenResponse | undefined>;
	fetchCurrentUserPlan?(): Promise<UserCurrentPlan | undefined>;
}

export function isRimeforgeAccountActionRequest(
	request: ProviderActionRequest,
): request is RimeforgeAccountActionRequest {
	return request.action === "rimeforgeAccount";
}

export async function executeRimeforgeAccountAction(
	request: RimeforgeAccountActionRequest,
	service: RimeforgeAccountOperations,
): Promise<unknown> {
	switch (request.operation) {
		case "fetchMe":
			return service.fetchMe();
		case "fetchBalance":
			return service.fetchBalance(request.userId);
		case "fetchUsageTransactions":
			return service.fetchUsageTransactions(request.userId);
		case "fetchPaymentTransactions":
			return service.fetchPaymentTransactions(request.userId);
		case "fetchUserOrganizations":
			return service.fetchUserOrganizations();
		case "fetchOrganizationBalance":
			return service.fetchOrganizationBalance(request.organizationId);
		case "fetchOrganizationUsageTransactions":
			return service.fetchOrganizationUsageTransactions({
				organizationId: request.organizationId,
				memberId: request.memberId,
			});
		case "switchAccount":
			await service.switchAccount(request.organizationId);
			return { updated: true };
		case "fetchFeaturebaseToken":
			return service.fetchFeaturebaseToken?.();
		case "fetchCurrentUserPlan":
			return service.fetchCurrentUserPlan?.();
		default: {
			const exhaustive: never = request;
			throw new Error(
				`Unsupported Rimeforge account operation: ${String(exhaustive)}`,
			);
		}
	}
}

export interface ProviderActionExecutor {
	runProviderAction(request: ProviderActionRequest): Promise<{
		result: unknown;
	}>;
}

export class RpcRimeforgeAccountService implements RimeforgeAccountOperations {
	private readonly executor: ProviderActionExecutor;

	constructor(executor: ProviderActionExecutor) {
		this.executor = executor;
	}

	public async fetchMe(): Promise<RimeforgeAccountUser> {
		return this.request<RimeforgeAccountUser>({
			action: "rimeforgeAccount",
			operation: "fetchMe",
		});
	}

	public async fetchBalance(userId?: string): Promise<RimeforgeAccountBalance> {
		return this.request<RimeforgeAccountBalance>({
			action: "rimeforgeAccount",
			operation: "fetchBalance",
			...(userId?.trim() ? { userId: userId.trim() } : {}),
		});
	}

	public async fetchUsageTransactions(
		userId?: string,
	): Promise<RimeforgeAccountUsageTransaction[]> {
		return this.request<RimeforgeAccountUsageTransaction[]>({
			action: "rimeforgeAccount",
			operation: "fetchUsageTransactions",
			...(userId?.trim() ? { userId: userId.trim() } : {}),
		});
	}

	public async fetchPaymentTransactions(
		userId?: string,
	): Promise<RimeforgeAccountPaymentTransaction[]> {
		return this.request<RimeforgeAccountPaymentTransaction[]>({
			action: "rimeforgeAccount",
			operation: "fetchPaymentTransactions",
			...(userId?.trim() ? { userId: userId.trim() } : {}),
		});
	}

	public async fetchUserOrganizations(): Promise<RimeforgeAccountOrganization[]> {
		return this.request<RimeforgeAccountOrganization[]>({
			action: "rimeforgeAccount",
			operation: "fetchUserOrganizations",
		});
	}

	public async fetchOrganizationBalance(
		organizationId: string,
	): Promise<RimeforgeAccountOrganizationBalance> {
		const orgId = organizationId.trim();
		if (!orgId) {
			throw new Error("organizationId is required");
		}
		return this.request<RimeforgeAccountOrganizationBalance>({
			action: "rimeforgeAccount",
			operation: "fetchOrganizationBalance",
			organizationId: orgId,
		});
	}

	public async fetchOrganizationUsageTransactions(input: {
		organizationId: string;
		memberId?: string;
	}): Promise<RimeforgeAccountOrganizationUsageTransaction[]> {
		const orgId = input.organizationId.trim();
		if (!orgId) {
			throw new Error("organizationId is required");
		}
		return this.request<RimeforgeAccountOrganizationUsageTransaction[]>({
			action: "rimeforgeAccount",
			operation: "fetchOrganizationUsageTransactions",
			organizationId: orgId,
			...(input.memberId?.trim() ? { memberId: input.memberId.trim() } : {}),
		});
	}

	public async switchAccount(organizationId?: string | null): Promise<void> {
		await this.request<{ updated: boolean }>({
			action: "rimeforgeAccount",
			operation: "switchAccount",
			organizationId: organizationId?.trim() || null,
		});
	}

	public async fetchFeaturebaseToken(): Promise<
		FeaturebaseTokenResponse | undefined
	> {
		return this.request<FeaturebaseTokenResponse | undefined>({
			action: "rimeforgeAccount",
			operation: "fetchFeaturebaseToken",
		});
	}

	public async fetchCurrentUserPlan(): Promise<UserCurrentPlan | undefined> {
		return this.request<UserCurrentPlan | undefined>({
			action: "rimeforgeAccount",
			operation: "fetchCurrentUserPlan",
		});
	}

	private async request<T>(request: RimeforgeAccountActionRequest): Promise<T> {
		const response = await this.executor.runProviderAction(request);
		return response.result as T;
	}
}
