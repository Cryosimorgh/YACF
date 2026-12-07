// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { setClineClientIdentity } from "@rimeforge/shared";
import { getCliBuildInfo } from "./common";

export function registerClineClientIdentity(name: string): void {
	const { version } = getCliBuildInfo();
	setClineClientIdentity({
		name,
		version,
		platform: "cli",
		platformVersion: version,
	});
}
