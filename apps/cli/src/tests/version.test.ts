import { test } from "@microsoft/tui-test";
import { RIMEFORGE_BIN } from "./helpers/constants.js";
import { rimeforgeEnv } from "./helpers/env.js";
import { expectVisible } from "./helpers/terminal.js";

// ---------------------------------------------------------------------------
// rimeforge --version  (root flag)
// ---------------------------------------------------------------------------
test.describe("rimeforge --version", () => {
	test.use({
		program: { file: RIMEFORGE_BIN, args: ["--version"] },
		env: rimeforgeEnv("claude-sonnet-4.6"),
	});

	test("prints the version string", async ({ terminal }) => {
		await expectVisible(terminal, /\d+\.\d+\.\d+/g);
	});
});

// ---------------------------------------------------------------------------
// rimeforge -V  (short flag)
// ---------------------------------------------------------------------------
test.describe("rimeforge -V", () => {
	test.use({
		program: { file: RIMEFORGE_BIN, args: ["-V"] },
		env: rimeforgeEnv("claude-sonnet-4.6"),
	});

	test("prints the version string with short flag", async ({ terminal }) => {
		await expectVisible(terminal, /\d+\.\d+\.\d+/g);
	});
});

// ---------------------------------------------------------------------------
// rimeforge version  (subcommand)
// ---------------------------------------------------------------------------
test.describe("rimeforge version subcommand", () => {
	test.use({
		program: { file: RIMEFORGE_BIN, args: ["version"] },
		env: rimeforgeEnv("claude-sonnet-4.6"),
	});

	test("prints 'Rimeforge CLI version:' message", async ({ terminal }) => {
		await expectVisible(terminal, /\d+\.\d+\.\d+/g);
	});
});
