// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { setRimeforgeClientIdentity } from "@rimeforge/shared"
import { HostProvider } from "@/hosts/host-provider"
import { ExtensionRegistryInfo } from "@/registry"
import { EmptyRequest } from "@/shared/proto/rimeforge/common"
import { RimeforgeClient } from "@/shared/rimeforge"
import { Logger } from "@/shared/services/Logger"

export async function registerRimeforgeClientIdentity(): Promise<void> {
	try {
		const host = await HostProvider.env.getHostVersion(EmptyRequest.create({}))
		setRimeforgeClientIdentity({
			name: host.rimeforgeType || RimeforgeClient.VSCode,
			version: host.rimeforgeVersion || ExtensionRegistryInfo.version,
			platform: host.platform || undefined,
			platformVersion: host.version || undefined,
		})
	} catch (error) {
		Logger.log("Failed to get IDE/platform info via HostBridge EnvService.getHostVersion", error)
		setRimeforgeClientIdentity({
			name: RimeforgeClient.VSCode,
			version: ExtensionRegistryInfo.version,
		})
	}
}
