import type { EmptyRequest } from "@shared/proto/rimeforge/common"
import type { MarketplaceLocalInstalledEntries } from "@shared/proto/rimeforge/marketplace"
import type { Controller } from "../index"
import { listLocalMarketplaceInstalledEntries } from "./marketplace-helpers"

export async function listMarketplaceLocalInstalledEntries(
	controller: Controller,
	_request: EmptyRequest,
): Promise<MarketplaceLocalInstalledEntries> {
	return listLocalMarketplaceInstalledEntries(controller)
}
