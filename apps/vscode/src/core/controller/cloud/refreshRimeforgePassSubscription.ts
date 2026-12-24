import { Empty, type EmptyRequest } from "@shared/proto/rimeforge/common"
import type { Controller } from "../index"

/** Re-checks the account's RimeforgePass plan; the coordinator re-posts state when the answer changes. */
export async function refreshRimeforgePassSubscription(controller: Controller, _request: EmptyRequest): Promise<Empty> {
	await controller.refreshRimeforgePassSubscription()
	return Empty.create()
}
