import { describe, expect, it } from "bun:test";
import { nightlifyPackageJson } from "./nightlify.mjs";

const fixture = {
	name: "claude-dev",
	displayName: "Rimeforge",
	publisher: "saoudrizwan",
	version: "4.0.0",
	main: "./dist/extension.js",
	contributes: {
		viewsContainers: {
			activitybar: [
				{
					id: "claude-dev-ActivityBar",
					title: "Rimeforge",
					icon: "assets/icon.svg",
				},
			],
		},
		views: {
			"claude-dev-ActivityBar": [
				{ type: "webview", id: "claude-dev.SidebarProvider" },
			],
		},
		commands: [{ command: "rimeforge.plusButtonClicked", title: "New Task" }],
		keybindings: [{ command: "rimeforge.addToChat", key: "ctrl+'" }],
		menus: {
			"view/title": [
				{
					command: "rimeforge.plusButtonClicked",
					when: "view == claude-dev.SidebarProvider",
				},
				// Mid-string references are NOT rewritten — a known limitation
				// shared with the standalone nightly's publish-nightly.mjs.
				{ command: "rimeforge.addToChat", when: "config.rimeforge.enableExtras" },
			],
		},
		configuration: {
			title: "Rimeforge",
			properties: { "rimeforge.enableExtras": { type: "boolean" } },
		},
	},
};

describe("nightlifyPackageJson", () => {
	const pkg = JSON.parse(
		nightlifyPackageJson(JSON.stringify(fixture, null, "\t"), "4.0.1752600000"),
	);

	it("sets the nightly identity and the supplied version", () => {
		expect(pkg.name).toBe("rimeforge-nightly");
		expect(pkg.displayName).toBe("Rimeforge (Nightly)");
		expect(pkg.version).toBe("4.0.1752600000");
		expect(pkg.publisher).toBe("saoudrizwan");
	});

	it("rewrites claude-dev IDs and the rimeforge.* namespace", () => {
		expect(pkg.contributes.viewsContainers.activitybar[0].id).toBe(
			"rimeforge-nightly-ActivityBar",
		);
		expect(pkg.contributes.viewsContainers.activitybar[0].title).toBe(
			"Rimeforge (Nightly)",
		);
		expect(Object.keys(pkg.contributes.views)).toEqual([
			"rimeforge-nightly-ActivityBar",
		]);
		expect(pkg.contributes.views["rimeforge-nightly-ActivityBar"][0].id).toBe(
			"rimeforge-nightly.SidebarProvider",
		);
		expect(pkg.contributes.commands[0].command).toBe(
			"rimeforge-nightly.plusButtonClicked",
		);
		expect(pkg.contributes.keybindings[0].command).toBe(
			"rimeforge-nightly.addToChat",
		);
		expect(Object.keys(pkg.contributes.configuration.properties)).toEqual([
			"rimeforge-nightly.enableExtras",
		]);
	});

	it("rewrites when-clauses that start with a rewritten ID, but not mid-string references", () => {
		const [gated, midString] = pkg.contributes.menus["view/title"];
		expect(gated.when).toBe("view == rimeforge-nightly.SidebarProvider");
		// Documented limitation: `config.rimeforge.` does not match the `"rimeforge.`
		// pattern, so it survives unrewritten (matches publish-nightly.mjs).
		expect(midString.when).toBe("config.rimeforge.enableExtras");
	});

	it("requires a version", () => {
		expect(() => nightlifyPackageJson("{}", undefined)).toThrow(/version/);
	});
});
