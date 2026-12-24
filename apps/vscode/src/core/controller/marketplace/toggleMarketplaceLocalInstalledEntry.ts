import type {
	MarketplaceLocalInstalledEntries,
	ToggleMarketplaceLocalInstalledEntryRequest,
} from "@shared/proto/rimeforge/marketplace"
import type { Controller } from "../index"
import { toggleLocalMarketplaceInstalledEntry } from "./marketplace-helpers"

export async function toggleMarketplaceLocalInstalledEntry(
	controller: Controller,
	request: ToggleMarketplaceLocalInstalledEntryRequest,
): Promise<MarketplaceLocalInstalledEntries> {
	return toggleLocalMarketplaceInstalledEntry(controller, request)
}
