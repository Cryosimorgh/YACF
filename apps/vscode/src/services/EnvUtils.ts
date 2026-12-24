import { HostProvider } from "@/hosts/host-provider"
import { ExtensionRegistryInfo } from "@/registry"
import { EmptyRequest } from "@/shared/proto/rimeforge/common"
import { Logger } from "@/shared/services/Logger"

// Canonical header names for extra client/host context
const RimeforgeHeaders = {
	PLATFORM: "X-PLATFORM",
	PLATFORM_VERSION: "X-PLATFORM-VERSION",
	CLIENT_VERSION: "X-CLIENT-VERSION",
	CLIENT_TYPE: "X-CLIENT-TYPE",
	CORE_VERSION: "X-CORE-VERSION",
	IS_MULTIROOT: "X-IS-MULTIROOT",
} as const

export function buildExternalBasicHeaders(): Record<string, string> {
	return {
		"User-Agent": `Rimeforge/${ExtensionRegistryInfo.version}`,
	}
}

export async function buildBasicRimeforgeHeaders(): Promise<Record<string, string>> {
	const headers: Record<string, string> = buildExternalBasicHeaders()
	try {
		const host = await HostProvider.env.getHostVersion(EmptyRequest.create({}))
		headers[RimeforgeHeaders.PLATFORM] = host.platform || "unknown"
		headers[RimeforgeHeaders.PLATFORM_VERSION] = host.version || "unknown"
		headers[RimeforgeHeaders.CLIENT_TYPE] = host.rimeforgeType || "unknown"
		headers[RimeforgeHeaders.CLIENT_VERSION] = host.rimeforgeVersion || "unknown"
	} catch (error) {
		Logger.log("Failed to get IDE/platform info via HostBridge EnvService.getHostVersion", error)
		headers[RimeforgeHeaders.PLATFORM] = "unknown"
		headers[RimeforgeHeaders.PLATFORM_VERSION] = "unknown"
		headers[RimeforgeHeaders.CLIENT_TYPE] = "unknown"
		headers[RimeforgeHeaders.CLIENT_VERSION] = "unknown"
	}
	headers[RimeforgeHeaders.CORE_VERSION] = ExtensionRegistryInfo.version

	return headers
}
