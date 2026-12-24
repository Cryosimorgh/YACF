// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import {
	type RimeforgeClientIdentity,
	getRimeforgeClientIdentity,
} from "@rimeforge/shared/browser";

const DEFAULT_RIMEFORGE_REQUEST_HEADERS: Record<string, string> = {
	"HTTP-Referer": "https://rimeforge.bot",
	"X-Title": "Rimeforge",
	"X-IS-MULTIROOT": "false",
	"X-CLIENT-TYPE": "rimeforge-sdk",
};

function trimNonEmpty(value: string | undefined): string | undefined {
	const trimmed = value?.trim();
	return trimmed && trimmed.length > 0 ? trimmed : undefined;
}

export function buildRimeforgeClientHeaders(
	identity: RimeforgeClientIdentity | undefined = getRimeforgeClientIdentity(),
): Record<string, string> {
	const clientType =
		trimNonEmpty(identity?.name) ??
		DEFAULT_RIMEFORGE_REQUEST_HEADERS["X-CLIENT-TYPE"];
	const clientVersion = trimNonEmpty(identity?.version) ?? "unknown";
	return {
		...DEFAULT_RIMEFORGE_REQUEST_HEADERS,
		"User-Agent": `Rimeforge/${clientVersion}`,
		"X-CLIENT-TYPE": clientType,
		"X-CLIENT-VERSION": clientVersion,
		"X-PLATFORM": trimNonEmpty(identity?.platform) ?? clientType,
		"X-PLATFORM-VERSION":
			trimNonEmpty(identity?.platformVersion) ?? clientVersion,
	};
}
