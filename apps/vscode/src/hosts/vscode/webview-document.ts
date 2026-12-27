import type { GrpcRequest } from "@/shared/WebviewMessage"

/** A browser document owns observers, never the agent or its model stream. */
export class WebviewDocument {
	private readonly subscriptions = new Set<string>()
	private retired = false

	constructor(private readonly cancelSubscription: (requestId: string) => void) {}

	get active(): boolean {
		return !this.retired
	}

	observe(request: GrpcRequest): boolean {
		// Only notification subscriptions are safe to cancel on renderer teardown.
		if (!this.active || !request.is_streaming || !request.method.startsWith("subscribeTo")) return false
		this.subscriptions.add(request.request_id)
		return true
	}

	forget(requestId: string): void {
		this.subscriptions.delete(requestId)
	}

	// A handler may have registered its cleanup after retirement.
	finishRegistration(requestId: string): void {
		if (!this.active) this.cancelSubscription(requestId)
	}

	retire(): void {
		if (this.retired) return
		this.retired = true
		for (const id of this.subscriptions) this.cancelSubscription(id)
		this.subscriptions.clear()
	}
}
