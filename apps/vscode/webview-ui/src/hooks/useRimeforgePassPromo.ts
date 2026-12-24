// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
export const RIMEFORGE_PASS_PROVIDER_ID = "rimeforge-pass"
export function useRimeforgePassPromo() {
	return {
		isRimeforgePassEnabled: false,
		isUsingRimeforgePass: false,
		subscribeUrl: "",
		manageSubscriptionUrl: "",
		openSubscribePage: () => {},
		openManageSubscriptionPage: () => {},
		selectRimeforgePassProvider: async () => false,
		switchToRimeforgePassProvider: async () => {},
	}
}
