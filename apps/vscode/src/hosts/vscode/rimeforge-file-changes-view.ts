import * as vscode from "vscode"
import path from "node:path"
import type { Controller } from "@/core/controller"
import type { FileChange } from "@/sdk/rimeforge-file-changes"
import { HostProvider } from "@/hosts/host-provider"

class ChangeItem extends vscode.TreeItem {
	constructor(readonly change: FileChange) {
		super(path.relative(change.cwd, change.file), vscode.TreeItemCollapsibleState.None)
		this.contextValue = "rimeforgeFileChange"
		this.id = change.id
		this.resourceUri = vscode.Uri.file(change.file)
		const kind = change.before === null ? "Added" : change.after === null ? "Deleted" : "Modified"
		this.description = kind + " · " + change.sessionId.slice(0, 8)
		this.tooltip = kind + " · " + new Date(change.at).toLocaleString() + "\n" + change.file
		this.iconPath = new vscode.ThemeIcon(change.before === null ? "diff-added" : change.after === null ? "diff-removed" : "diff-modified")
		this.command = { command: "rimeforge.changes.diff", title: "Review change", arguments: [this] }
	}
}

export function registerFileChanges(controller: Controller): vscode.Disposable[] {
	const emitter = new vscode.EventEmitter<void>()
	const journal = controller.fileChanges
	const unsubscribe = journal.subscribe(() => emitter.fire())
	const view = vscode.window.createTreeView("rimeforge.changedFiles", {
		treeDataProvider: { onDidChangeTreeData: emitter.event, getChildren: () => journal.list().map(change => new ChangeItem(change)), getTreeItem: item => item },
		showCollapseAll: false,
	})
	view.message = "Recorded agent edits in this window. Select a change to review its diff; use Roll Back to revert it."
	const diff = vscode.commands.registerCommand("rimeforge.changes.diff", async (item?: ChangeItem) => {
		const change = journal.list().find(row => row.id === item?.change.id)
		if (!change) return
		await HostProvider.diff.openMultiFileDiff({
			title: "RimeForge edit · " + path.basename(change.file),
			diffs: [{ filePath: change.file, leftContent: change.before?.data.toString("utf8") ?? "", rightContent: change.after?.data.toString("utf8") ?? "" }],
		})
	})
	const rollback = vscode.commands.registerCommand("rimeforge.changes.rollback", async (item?: ChangeItem) => {
		const change = journal.list().find(row => row.id === item?.change.id)
		if (!change) return
		const canWrite = () => vscode.workspace.isTrusted && controller.canApplyExtensionUpdate() &&
			!vscode.workspace.textDocuments.some(doc => doc.isDirty && path.resolve(doc.uri.fsPath) === path.resolve(change.file))
		try {
			if (!canWrite()) throw new Error("Wait for the agent to finish and save any unsaved changes.")
			const answer = await vscode.window.showWarningMessage("Roll back this recorded edit to " + path.relative(change.cwd, change.file) + "?", { modal: true }, "Roll Back")
			if (answer !== "Roll Back") return
			await journal.rollback(change.id, canWrite)
			void vscode.window.showInformationMessage("RimeForge: recorded edit rolled back.")
		} catch (error) {
			void vscode.window.showErrorMessage("RimeForge: " + (error instanceof Error ? error.message : "Rollback failed"))
		}
	})
	return [view, emitter, diff, rollback, { dispose: unsubscribe }]
}
