import { StringRequest } from "@shared/proto/rimeforge/common"
import { UiServiceClient } from "@/services/grpc-client"

// RimeforgePass subscription signup page in the dashboard (requires auth).
const RIMEFORGE_PASS_SUBSCRIBE_PATH = "/onboarding/individual-plan"
const RIMEFORGE_PASS_USAGE_PATH = "/dashboard/subscription"
export const DEFAULT_APP_BASE_URL = "https://app.rimeforge.bot"

// Module-level so the pending intent survives OnboardingView unmounting: handleAuthCallback
// completes the welcome view (unmounting onboarding) before it pushes the auth-status update
// that sets rimeforgeUser, so this must outlive the component to fire the redirect.
let pendingRimeforgePassSubscribe = false

export function setPendingRimeforgePassSubscribe(pending: boolean): void {
	pendingRimeforgePassSubscribe = pending
}

// Appends a dashboard path to the app base URL, preserving any path prefix in
// the base (new URL(path, base) would drop it for leading-slash paths).
function joinAppBaseUrl(appBaseUrl: string | undefined, path: string): string {
	const baseUrl = appBaseUrl || DEFAULT_APP_BASE_URL
	return `${baseUrl.replace(/\/+$/, "")}${path}`
}

// Opens the RimeforgePass subscription page once a pending signup is authenticated (guarded so it fires once).
export function openRimeforgePassSubscriptionIfPending(appBaseUrl: string | undefined): void {
	if (!pendingRimeforgePassSubscribe) {
		return
	}
	pendingRimeforgePassSubscribe = false
	UiServiceClient.openUrl(StringRequest.create({ value: joinAppBaseUrl(appBaseUrl, RIMEFORGE_PASS_SUBSCRIBE_PATH) })).catch(
		(err) => console.error("Failed to open RimeforgePass subscription page:", err),
	)
}

export function buildRimeforgePassSubscriptionPageUrl(appBaseUrl: string | undefined): string {
	// RimeforgePass always bills the personal account, so force the personal
	// dashboard context for org-context users (matches EntitlementError and
	// the CLI's subscription links).
	return `${joinAppBaseUrl(appBaseUrl, RIMEFORGE_PASS_USAGE_PATH)}?personal=true`
}

// Signup/subscribe page for users who don't have a RimeforgePass subscription yet.
export function buildRimeforgePassSubscribeUrl(appBaseUrl: string | undefined): string {
	return joinAppBaseUrl(appBaseUrl, RIMEFORGE_PASS_SUBSCRIBE_PATH)
}
