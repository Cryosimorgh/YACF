import * as vscode from "vscode"
import { ExtensionRegistryInfo } from "@/registry"
import { OpenRimeforgeSidebarPanelRequest, OpenRimeforgeSidebarPanelResponse } from "@/shared/proto/index.host"

export async function openRimeforgeSidebarPanel(_: OpenRimeforgeSidebarPanelRequest): Promise<OpenRimeforgeSidebarPanelResponse> {
	await vscode.commands.executeCommand(`${ExtensionRegistryInfo.views.Sidebar}.focus`)
	return {}
}
