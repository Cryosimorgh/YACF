// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import {
	listLocalProviders as internalListLocalProviders,
	type ProviderSettingsManager,
} from "@rimeforge/core";

export async function listLocalProviders(
	manager: ProviderSettingsManager,
): ReturnType<typeof internalListLocalProviders> {
	return await internalListLocalProviders(manager, {
		isRimeforgePassEnabled: true,
	});
}
