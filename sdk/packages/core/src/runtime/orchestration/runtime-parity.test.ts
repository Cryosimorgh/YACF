// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentTool } from "@rimeforge/shared";
import { setRimeforgeDir, setHomeDir } from "@rimeforge/shared/storage";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createBuiltinTools } from "../../extensions/tools";
import { DefaultRuntimeBuilder } from "./runtime-builder";

type LegacyConfig = {
	providerId: string;
	modelId: string;
	apiKey: string;
	systemPrompt: string;
	cwd: string;
	enableTools: boolean;
	enableSpawnAgent: boolean;
	enableAgentTeams: boolean;
};

function legacyBuiltinTools(cwd: string): AgentTool[] {
	return createBuiltinTools({
		cwd,
		enableReadFiles: true,
		enableSearch: true,
		enableBash: true,
		enableWebFetch: true,
	});
}

function legacyBuildRuntimeEnvironment(
	config: LegacyConfig,
	createSpawnTool?: () => AgentTool,
): AgentTool[] {
	const tools: AgentTool[] = [];
	if (config.enableTools) {
		tools.push(...legacyBuiltinTools(config.cwd));
	}
	if (config.enableSpawnAgent && createSpawnTool) {
		const spawnTool = createSpawnTool();
		tools.push({
			...spawnTool,
			execute: async (input, context) => spawnTool.execute(input, context),
		});
	}
	return tools;
}

function normalizeParityToolNames(toolNames: string[]): string[] {
	// Skills are discovered from user/workspace config and can appear in tests
	// depending on the machine state. MCP tools may also be configured outside
	// the test workspace. They are intentionally excluded from strict legacy
	// parity checks.
	return toolNames.filter(
		(toolName) => toolName !== "skills" && !toolName.includes("__"),
	);
}

function makeEmptyWorkspaceCwd(): string {
	return mkdtempSync(join(tmpdir(), "runtime-parity-"));
}

function makeSpawnTool(): AgentTool {
	return {
		name: "spawn_agent",
		description: "Spawn a subagent",
		inputSchema: { type: "object", properties: {}, required: [] },
		execute: async () => ({ ok: true }),
	};
}

describe("runtime tool parity", () => {
	const envSnapshot = {
		HOME: process.env.HOME,
		RIMEFORGE_DIR: process.env.RIMEFORGE_DIR,
	};
	let isolatedHomeDir = "";

	beforeEach(() => {
		isolatedHomeDir = mkdtempSync(join(tmpdir(), "runtime-parity-home-"));
		process.env.HOME = isolatedHomeDir;
		process.env.RIMEFORGE_DIR = join(isolatedHomeDir, ".rimeforge");
		setHomeDir(isolatedHomeDir);
		setRimeforgeDir(process.env.RIMEFORGE_DIR);
	});

	afterEach(() => {
		process.env.HOME = envSnapshot.HOME;
		process.env.RIMEFORGE_DIR = envSnapshot.RIMEFORGE_DIR;
		setHomeDir(envSnapshot.HOME ?? "~");
		setRimeforgeDir(envSnapshot.RIMEFORGE_DIR ?? join("~", ".rimeforge"));
	});

	it("matches legacy tool list when tools+spawn are enabled", async () => {
		const config: LegacyConfig = {
			providerId: "anthropic",
			modelId: "claude-sonnet-4-6",
			apiKey: "key",
			systemPrompt: "test",
			cwd: makeEmptyWorkspaceCwd(),
			enableTools: true,
			enableSpawnAgent: true,
			enableAgentTeams: false,
		};
		const createSpawnTool = makeSpawnTool;
		const expected = normalizeParityToolNames(
			legacyBuildRuntimeEnvironment(config, createSpawnTool).map(
				(tool) => tool.name,
			),
		);
		const runtime = await new DefaultRuntimeBuilder().build({
			config,
			createSpawnTool,
		});
		const actual = runtime.tools.map((tool) => tool.name);

		// UX delegation is a new addition; retain parity for the existing tools.
		expect(actual).toContain("ux_verifier");
		expect(
			normalizeParityToolNames(actual.filter((name) => name !== "ux_verifier")),
		).toEqual(expected);
	});

	it("matches legacy tool list when only spawn is enabled", async () => {
		const config: LegacyConfig = {
			providerId: "anthropic",
			modelId: "claude-sonnet-4-6",
			apiKey: "key",
			systemPrompt: "test",
			cwd: makeEmptyWorkspaceCwd(),
			enableTools: false,
			enableSpawnAgent: true,
			enableAgentTeams: false,
		};
		const createSpawnTool = makeSpawnTool;
		const expected = normalizeParityToolNames(
			legacyBuildRuntimeEnvironment(config, createSpawnTool).map(
				(tool) => tool.name,
			),
		);
		const runtime = await new DefaultRuntimeBuilder().build({
			config,
			createSpawnTool,
		});
		const actual = runtime.tools.map((tool) => tool.name);

		expect(normalizeParityToolNames(actual)).toEqual(expected);
	});

	it("matches legacy tool list when tools+spawn are disabled", async () => {
		const config: LegacyConfig = {
			providerId: "anthropic",
			modelId: "claude-sonnet-4-6",
			apiKey: "key",
			systemPrompt: "test",
			cwd: makeEmptyWorkspaceCwd(),
			enableTools: false,
			enableSpawnAgent: false,
			enableAgentTeams: false,
		};
		const expected = normalizeParityToolNames(
			legacyBuildRuntimeEnvironment(config).map((tool) => tool.name),
		);
		const runtime = await new DefaultRuntimeBuilder().build({ config });
		const actual = runtime.tools.map((tool) => tool.name);

		expect(normalizeParityToolNames(actual)).toEqual(expected);
	});
});
