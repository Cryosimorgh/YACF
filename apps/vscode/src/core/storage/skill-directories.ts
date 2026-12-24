// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import os from "os"
import * as path from "path"

const SKILL_DIRECTORY_NAMES = {
	rimeforgeruleSkillsDir: ".rimeforgerules/skills",
	rimeforgeSkillsDir: ".rimeforge/skills",
	claudeSkillsDir: ".claude/skills",
	agentsSkillsDir: ".agents/skills",
} as const

export type SkillsScanDirectory = {
	path: string
	source: "project" | "global"
}

function getRimeforgeHomePath(): string {
	return path.join(os.homedir(), ".rimeforge")
}

function getRimeforgeSkillsDirectoryPath(): string {
	return path.join(getRimeforgeHomePath(), "skills")
}

function getAgentSkillsDirectoryPath(): string {
	return path.join(os.homedir(), ".agents", "skills")
}

/**
 * Returns the list of skills directories to scan without creating them.
 * Order is project directories first, then global directories.
 */
export function getSkillsDirectoriesForScan(cwd: string): SkillsScanDirectory[] {
	return [
		{ path: path.join(cwd, SKILL_DIRECTORY_NAMES.rimeforgeruleSkillsDir), source: "project" },
		{ path: path.join(cwd, SKILL_DIRECTORY_NAMES.rimeforgeSkillsDir), source: "project" },
		{ path: path.join(cwd, SKILL_DIRECTORY_NAMES.claudeSkillsDir), source: "project" },
		{ path: path.join(cwd, SKILL_DIRECTORY_NAMES.agentsSkillsDir), source: "project" },
		{ path: getRimeforgeSkillsDirectoryPath(), source: "global" },
		{ path: getAgentSkillsDirectoryPath(), source: "global" },
	]
}
