// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
export const CLINE_PASS_PROVIDER_ID = "cline-pass"
export function useClinePassPromo() {
	return {
		isClinePassEnabled: false,
		isUsingClinePass: false,
		subscribeUrl: "",
		manageSubscriptionUrl: "",
		openSubscribePage: () => {},
		openManageSubscriptionPage: () => {},
		selectClinePassProvider: async () => false,
		switchToClinePassProvider: async () => {},
	}
}
