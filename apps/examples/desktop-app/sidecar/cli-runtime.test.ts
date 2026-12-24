import { describe, expect, it, vi } from "vitest";
import { adoptDesktopCliRuntime, ensureHubWithDesktopCli } from "./cli-runtime";

describe("ensureHubWithDesktopCli", () => {
	it("asks the bundled CLI to start or reuse the Hub and returns only its URL", async () => {
		const run = vi.fn(
			async () =>
				'warming up\n{"url":"ws://127.0.0.1:25463/hub","authToken":"secret","cwd":"/work"}\n',
		);

		await expect(
			ensureHubWithDesktopCli("/opt/rimeforge/rimeforge-cli", "/work", {
				env: { PATH: "/usr/bin" },
				run,
			}),
		).resolves.toEqual({ url: "ws://127.0.0.1:25463/hub" });
		expect(run).toHaveBeenCalledWith(
			"/opt/rimeforge/rimeforge-cli",
			["hub", "ensure", "--json", "--cwd", "/work"],
			{
				cwd: "/work",
				env: {
					PATH: "/usr/bin",
					RIMEFORGE_NO_AUTO_UPDATE: "1",
					RIMEFORGE_HUB_LAUNCHER_CLIENT: "rimeforge-desktop",
					RIMEFORGE_HUB_LAUNCHER_VERSION: expect.stringMatching(/^\d+\.\d+\.\d+/),
					RIMEFORGE_HUB_LAUNCHER_TRANSPORT: "local",
				},
				timeoutMs: 60_000,
			},
		);
	});

	it("rejects when the CLI does not report a Hub URL", async () => {
		await expect(
			ensureHubWithDesktopCli("/opt/rimeforge/rimeforge-cli", "/work", {
				env: {},
				run: async () => "",
			}),
		).rejects.toThrow("did not report a Hub URL");
	});
});

describe("adoptDesktopCliRuntime", () => {
	it("routes Hub spawns through the bundled CLI and restores the workspace cwd", () => {
		const env: NodeJS.ProcessEnv = {
			BUN_BE_BUN: "1",
			RIMEFORGE_DESKTOP_CLI_PATH:
				"/Applications/Rimeforge.app/Contents/MacOS/rimeforge-cli",
			RIMEFORGE_DESKTOP_WORKSPACE_ROOT: "/Users/dev/project",
		};
		const chdir = vi.fn();
		const setLauncher = vi.fn();
		const setPluginLauncher = vi.fn();

		expect(
			adoptDesktopCliRuntime({ env, chdir, setLauncher, setPluginLauncher }),
		).toEqual({
			cliPath: "/Applications/Rimeforge.app/Contents/MacOS/rimeforge-cli",
		});

		expect(env.BUN_BE_BUN).toBeUndefined();
		expect(env.RIMEFORGE_DESKTOP_WORKSPACE_ROOT).toBeUndefined();
		expect(env.RIMEFORGE_DESKTOP_CLI_PATH).toBe(
			"/Applications/Rimeforge.app/Contents/MacOS/rimeforge-cli",
		);
		expect(chdir).toHaveBeenCalledWith("/Users/dev/project");
		expect(setPluginLauncher).toHaveBeenCalledWith({
			command: env.RIMEFORGE_DESKTOP_CLI_PATH,
			argsPrefix: ["--plugin-sandbox"],
		});
		expect(setLauncher).toHaveBeenCalledWith({
			command: "/Applications/Rimeforge.app/Contents/MacOS/rimeforge-cli",
		});
	});

	it("keeps the default Hub launcher when no bundled CLI is provided", () => {
		const chdir = vi.fn();
		const setLauncher = vi.fn();
		const setPluginLauncher = vi.fn();

		expect(
			adoptDesktopCliRuntime({
				env: {},
				chdir,
				setLauncher,
				setPluginLauncher,
			}),
		).toEqual({
			cliPath: undefined,
		});
		expect(chdir).not.toHaveBeenCalled();
		expect(setLauncher).not.toHaveBeenCalled();
		expect(setPluginLauncher).not.toHaveBeenCalled();
	});
});
