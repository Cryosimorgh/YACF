// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import * as os from "node:os";
import type { RuntimeEnv } from "@rimeforge/shared";
import { displayName, version } from "../../package.json";

export function getCliBuildInfo(): RuntimeEnv {
	return {
		name: displayName,
		version,
		platform: "terminal",
		platform_version: process.version,
		os_type: os.platform(),
		os_version: os.version(),
	};
}
