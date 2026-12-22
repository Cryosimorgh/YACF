import path from "node:path"
import * as vscode from "vscode"
import type { Controller } from "@/core/controller"
import { HostProvider } from "@/hosts/host-provider"
import type { FileChange } from "@/sdk/rimeforge-file-changes"

class ChangeItem extends vscode.TreeItem {
	constructor(readonly change: FileChange) {
		super(path.relative(change.cwd, change.file), vscode.TreeItemCollapsibleState.None)
		this.contextValue = "rimeforgeFileChange"
		this.id = change.id
		this.resourceUri = vscode.Uri.file(change.file)
		const kind = change.before === null ? "Added" : change.after === null ? "Deleted" : "Modified"
		this.description = kind + " · " + change.sessionId.slice(0, 8)
		this.tooltip = kind + " · " + new Date(change.at).toLocaleString() + "\n" + change.file
		this.iconPath = new vscode.ThemeIcon(
			change.before === null ? "diff-added" : change.after === null ? "diff-removed" : "diff-modified",
		)
		this.command = { command: "rimeforge.changes.diff", title: "Review change", arguments: [this] }
	}
}

class SessionItem extends vscode.TreeItem {
	constructor(
		readonly sessionId: string,
		readonly changes: FileChange[],
	) {
		super("Chat " + sessionId.slice(0, 8), vscode.TreeItemCollapsibleState.Expanded)
		this.id = "chat:" + sessionId
		this.description = changes.length + " edits"
		this.tooltip = "Chat " + sessionId
		this.iconPath = new vscode.ThemeIcon("comment-discussion")
	}
}

class PromptItem extends vscode.TreeItem {
	constructor(
		readonly sessionId: string,
		readonly promptId: string,
		readonly changes: FileChange[],
	) {
		const prompt = changes[0]?.prompt
		super(
			prompt ? "Prompt " + prompt.ordinal + " — " + prompt.preview : "Unattributed edits",
			vscode.TreeItemCollapsibleState.Collapsed,
		)
		this.id = "prompt:" + sessionId + ":" + promptId
		this.description = changes.length + " edits"
		this.tooltip = prompt?.preview || "Prompt identity was unavailable when these edits were recorded."
		this.iconPath = new vscode.ThemeIcon("comment")
	}
}

type HistoryItem = SessionItem | PromptItem | ChangeItem

export function registerFileChanges(controller: Controller): vscode.Disposable[] {
	const emitter = new vscode.EventEmitter<void>()
	const journal = controller.fileChanges
	const unsubscribe = journal.subscribe(() => emitter.fire())
	const roots = () =>
		(vscode.workspace.workspaceFolders ?? [])
			.filter((folder) => folder.uri.scheme === "file")
			.map((folder) => folder.uri.fsPath)
	const scope = (change: FileChange) =>
		roots().some((root) => {
			const relative = path.relative(root, change.cwd)
			return relative === "" || (relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative))
		})
	const view = vscode.window.createTreeView<HistoryItem>("rimeforge.changedFiles", {
		treeDataProvider: {
			onDidChangeTreeData: emitter.event,
			getChildren: async (item?: HistoryItem): Promise<HistoryItem[]> => {
				if (item instanceof PromptItem) return item.changes.map((change) => new ChangeItem(change))
				if (item instanceof SessionItem) {
					const prompts = new Map<string, FileChange[]>()
					for (const change of item.changes) {
						const id = change.prompt?.id ?? "unknown"
						const group = prompts.get(id) ?? []
						group.push(change)
						prompts.set(id, group)
					}
					return [...prompts].map(([id, changes]) => new PromptItem(item.sessionId, id, changes))
				}
				if (item) return []
				try {
					await journal.refresh(roots())
					const sessions = new Map<string, FileChange[]>()
					for (const change of journal.list().filter(scope)) {
						const group = sessions.get(change.sessionId) ?? []
						group.push(change)
						sessions.set(change.sessionId, group)
					}
					view.message = sessions.size
						? "Saved per-prompt edit history. Expand a prompt to review or roll back individual edits."
						: "No recorded edits in this workspace yet."
					return [...sessions].map(([id, changes]) => new SessionItem(id, changes))
				} catch (error) {
					view.message = "Could not load saved edit history: " + String(error)
					return []
				}
			},
			getTreeItem: (item) => item,
		},
		showCollapseAll: true,
	})
	const visibility = view.onDidChangeVisibility((event) => {
		if (event.visible) emitter.fire()
	})
	const folders = vscode.workspace.onDidChangeWorkspaceFolders(() => emitter.fire())
	// Changes recorded by a different VS Code window are visible without
	// reopening the extension. No polling while the view is hidden.
	const timer = setInterval(() => {
		if (view.visible) emitter.fire()
	}, 5000)
	const diff = vscode.commands.registerCommand("rimeforge.changes.diff", async (item?: ChangeItem) => {
		const change = journal.list().find((row) => row.id === item?.change.id)
		if (!change || !scope(change)) return
		await HostProvider.diff.openMultiFileDiff({
			title: "RimeForge edit · " + path.basename(change.file),
			diffs: [
				{
					filePath: change.file,
					leftContent: change.before?.data.toString("utf8") ?? "",
					rightContent: change.after?.data.toString("utf8") ?? "",
				},
			],
		})
	})
	const rollback = vscode.commands.registerCommand("rimeforge.changes.rollback", async (item?: ChangeItem) => {
		const change = journal.list().find((row) => row.id === item?.change.id)
		if (!change || !scope(change)) return
		const canWrite = () =>
			vscode.workspace.isTrusted &&
			controller.canApplyExtensionUpdate() &&
			!vscode.workspace.textDocuments.some(
				(doc) => doc.isDirty && path.resolve(doc.uri.fsPath) === path.resolve(change.file),
			)
		try {
			if (!canWrite()) throw new Error("Wait for the agent to finish and save any unsaved changes.")
			const answer = await vscode.window.showWarningMessage(
				"Roll back this recorded edit to " + path.relative(change.cwd, change.file) + "?",
				{ modal: true },
				"Roll Back",
			)
			if (answer !== "Roll Back") return
			await journal.rollback(change.id, canWrite)
			void vscode.window.showInformationMessage("RimeForge: recorded edit rolled back.")
		} catch (error) {
			void vscode.window.showErrorMessage("RimeForge: " + (error instanceof Error ? error.message : "Rollback failed"))
		}
	})
	return [
		view,
		emitter,
		diff,
		rollback,
		visibility,
		folders,
		{
			dispose: () => {
				clearInterval(timer)
				unsubscribe()
			},
		},
	]
}
