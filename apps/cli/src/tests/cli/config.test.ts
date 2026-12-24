// ---------------------------------------------------------------------------
// rimeforge config - CLI tests
//
// Covers:
//   - `rimeforge config --config <dir>` - shows config for specific directory
//   - `rimeforge config --help`         - help page
// ---------------------------------------------------------------------------

import { test } from "@microsoft/tui-test";
import { RIMEFORGE_BIN, TERMINAL_WIDE } from "../helpers/constants.js";
import { rimeforgeEnv } from "../helpers/env.js";
import { expectVisible } from "../helpers/terminal.js";

test.describe("rimeforge config --help", () => {
	test.use({
		program: { file: RIMEFORGE_BIN, args: ["config", "--help"] },
		...TERMINAL_WIDE,
		env: rimeforgeEnv("default"),
	});

	test("shows config help page", async ({ terminal }) => {
		await expectVisible(terminal, ["Usage:", "--config"]);
	});
});
