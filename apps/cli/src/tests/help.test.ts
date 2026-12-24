import { test } from "@microsoft/tui-test";
import { RIMEFORGE_BIN } from "./helpers/constants.js";
import { rimeforgeEnv } from "./helpers/env.js";
import { expectVisible } from "./helpers/terminal.js";

const HELP_TERMINAL = { columns: 120, rows: 50 };

// ===========================================================================
// rimeforge --help  (root help)
// ===========================================================================
test.describe("rimeforge --help", () => {
	test.use({
		program: { file: RIMEFORGE_BIN, args: ["--help"] },
		env: rimeforgeEnv("claude-sonnet-4.6"),
		...HELP_TERMINAL,
	});

	test("shows Usage line and lists all subcommands", async ({ terminal }) => {
		await expectVisible(terminal, [
			"Usage:",
			"history|h",
			"auth [options]",
			"version",
			"update [options]",
			"hub ",
		]);
	});

	test("shows all root-level option flags", async ({ terminal }) => {
		await expectVisible(terminal, [
			"--plan",
			"--timeout",
			"--model",
			"--verbose",
			"--cwd",
			"--config",
			"--thinking",
			"--retries",
			"--json",
			"--acp",
			"--update",
		]);
	});
});

// ===========================================================================
// rimeforge -h  (short help flag)
// ===========================================================================
test.describe("rimeforge -h", () => {
	test.use({
		program: { file: RIMEFORGE_BIN, args: ["-h"] },
		env: rimeforgeEnv("claude-sonnet-4.6"),
		...HELP_TERMINAL,
	});

	test("shows Usage line with short flag", async ({ terminal }) => {
		await expectVisible(terminal, "Usage:");
	});
});

// ===========================================================================
// rimeforge history --help
// ===========================================================================
test.describe("rimeforge history --help", () => {
	test.use({
		program: { file: RIMEFORGE_BIN, args: ["history", "--help"] },
		env: rimeforgeEnv("claude-sonnet-4.6"),
		...HELP_TERMINAL,
	});

	test("shows history usage and all flags", async ({ terminal }) => {
		await expectVisible(terminal, ["Usage:", "--limit", "--config"]);
	});
});

// ===========================================================================
// rimeforge h --help  (history alias)
// ===========================================================================
test.describe("rimeforge h --help (history alias)", () => {
	test.use({
		program: { file: RIMEFORGE_BIN, args: ["h", "--help"] },
		env: rimeforgeEnv("claude-sonnet-4.6"),
		...HELP_TERMINAL,
	});

	test("shows history usage and flags via alias", async ({ terminal }) => {
		await expectVisible(terminal, ["Usage:", "--limit"]);
	});
});

// ===========================================================================
// rimeforge config --help
// ===========================================================================
test.describe("rimeforge config --help", () => {
	test.use({
		program: { file: RIMEFORGE_BIN, args: ["config", "--help"] },
		env: rimeforgeEnv("claude-sonnet-4.6"),
		...HELP_TERMINAL,
	});

	test("shows config usage and --config flag", async ({ terminal }) => {
		await expectVisible(terminal, ["Usage:", "--config"]);
	});
});

// ===========================================================================
// rimeforge auth --help
// ===========================================================================
test.describe("rimeforge auth --help", () => {
	test.use({
		program: { file: RIMEFORGE_BIN, args: ["auth", "--help"] },
		env: rimeforgeEnv("claude-sonnet-4.6"),
		...HELP_TERMINAL,
	});

	test("shows auth usage and all flags", async ({ terminal }) => {
		await expectVisible(terminal, [
			"Usage:",
			"--provider",
			"--apikey",
			"--modelid",
			"--baseurl",
			"--config",
		]);
	});
});

// ===========================================================================
// rimeforge version --help
// ===========================================================================
test.describe("rimeforge version --help", () => {
	test.use({
		program: { file: RIMEFORGE_BIN, args: ["version", "--help"] },
		env: rimeforgeEnv("claude-sonnet-4.6"),
		...HELP_TERMINAL,
	});

	test("shows version command usage", async ({ terminal }) => {
		await expectVisible(terminal, "Usage:");
	});
});

// ===========================================================================
// rimeforge update --help
// ===========================================================================
test.describe("rimeforge update --help", () => {
	test.use({
		program: { file: RIMEFORGE_BIN, args: ["update", "--help"] },
		env: rimeforgeEnv("claude-sonnet-4.6"),
		...HELP_TERMINAL,
	});

	test("shows update usage and --verbose flag", async ({ terminal }) => {
		await expectVisible(terminal, ["Usage:", "--verbose"]);
	});
});

// ===========================================================================
// rimeforge doctor --help
// ===========================================================================
test.describe("rimeforge doctor --help", () => {
	test.use({
		program: { file: RIMEFORGE_BIN, args: ["doctor", "--help"] },
		env: rimeforgeEnv("claude-sonnet-4.6"),
		...HELP_TERMINAL,
	});

	test("shows doctor usage and lists fix and log subcommands", async ({
		terminal,
	}) => {
		await expectVisible(terminal, ["Usage:", "fix", "log"]);
	});
});
