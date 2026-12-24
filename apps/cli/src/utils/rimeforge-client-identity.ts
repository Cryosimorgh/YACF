// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { setRimeforgeClientIdentity } from "@rimeforge/shared";
import { getCliBuildInfo } from "./common";

export function registerRimeforgeClientIdentity(name: string): void {
	const { version } = getCliBuildInfo();
	setRimeforgeClientIdentity({
		name,
		version,
		platform: "cli",
		platformVersion: version,
	});
}
