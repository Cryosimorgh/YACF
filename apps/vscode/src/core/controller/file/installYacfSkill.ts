// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { ensureAgentSkillsDirectoryExists } from "@core/storage/disk"
import type { InstallYacfSkillRequest, RefreshedSkills } from "@shared/proto/rimeforge/file"
import { HostProvider } from "@/hosts/host-provider"
import { installSkillFolder } from "@/sdk/yacf-skill-install"
import type { Controller } from ".."
import { refreshSkills } from "./refreshSkills"

export async function installYacfSkill(controller: Controller, request: InstallYacfSkillRequest): Promise<RefreshedSkills> {
	const workspace = request.isGlobal ? undefined : (await HostProvider.workspace.getWorkspacePaths({})).paths[0]
	if (!request.isGlobal && !workspace) throw new Error("Open a workspace or choose Global scope.")
	const root = await ensureAgentSkillsDirectoryExists({ isGlobal: request.isGlobal, workspacePath: workspace })
	await installSkillFolder(request.sourcePath, root)
	return refreshSkills(controller)
}
