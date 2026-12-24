// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { getRimeforgeClientIdentity, setRimeforgeClientIdentity } from "@rimeforge/shared";
import { afterEach, describe, expect, it } from "vitest";
import { buildRimeforgeClientHeaders } from "./rimeforge-client-headers";

afterEach(() => {
	setRimeforgeClientIdentity(undefined);
});

describe("buildRimeforgeClientHeaders", () => {
	it("falls back to the SDK client type when no identity is registered", () => {
		expect(getRimeforgeClientIdentity()).toBeUndefined();
		expect(buildRimeforgeClientHeaders()).toEqual({
			"HTTP-Referer": "https://rimeforge.bot",
			"X-Title": "Rimeforge",
			"X-IS-MULTIROOT": "false",
			"User-Agent": "Rimeforge/unknown",
			"X-CLIENT-TYPE": "rimeforge-sdk",
			"X-CLIENT-VERSION": "unknown",
			"X-PLATFORM": "rimeforge-sdk",
			"X-PLATFORM-VERSION": "unknown",
		});
	});

	it("stamps the registered client identity", () => {
		setRimeforgeClientIdentity({
			name: "VSCode Extension",
			version: "3.40.0",
			platform: "Visual Studio Code",
			platformVersion: "1.100.0",
		});

		expect(buildRimeforgeClientHeaders()).toMatchObject({
			"User-Agent": "Rimeforge/3.40.0",
			"X-CLIENT-TYPE": "VSCode Extension",
			"X-CLIENT-VERSION": "3.40.0",
			"X-PLATFORM": "Visual Studio Code",
			"X-PLATFORM-VERSION": "1.100.0",
		});
	});

	it("ignores blank identity fields and honors an explicit override", () => {
		setRimeforgeClientIdentity({ name: "  ", version: "9.9.9" });

		expect(buildRimeforgeClientHeaders()).toMatchObject({
			"X-CLIENT-TYPE": "rimeforge-sdk",
			"X-CLIENT-VERSION": "9.9.9",
			"X-PLATFORM": "rimeforge-sdk",
			"X-PLATFORM-VERSION": "9.9.9",
		});
		expect(
			buildRimeforgeClientHeaders({ name: "rimeforge-cli", version: "1.2.3" }),
		).toMatchObject({
			"X-CLIENT-TYPE": "rimeforge-cli",
			"X-CLIENT-VERSION": "1.2.3",
		});
	});
});
