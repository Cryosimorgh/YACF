// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { EmptyRequest } from "@shared/proto/cline/common"
import { useEffect, useState } from "react"
import { WorktreeServiceClient } from "@/services/grpc-client"
import ComposerIconMenu from "./ComposerIconMenu"

export function withGitCompletion(text: string, branch: string): string {
	if (!branch || /^\s*\/(?:compact|smol|newtask)(?:\s|$)/i.test(text)) return text
	return text + "\n\n[RimeForge: Push to Git when done]\nAfter successfully implementing and verifying this task, use the existing Git tools or terminal to review git status and diff. Generate a concise, accurate commit message from the actual changes, stage only files changed for this task, and commit them. Push the resulting HEAD to the selected destination branch on origin: " + JSON.stringify(branch) + ". Verify the remote and branch, do not switch branches, force-push, reset, overwrite unrelated work, include secrets, or bypass command approvals. If the push would include unrelated commits, the destination diverges, checks fail, or the remote is missing, stop and report the issue. Report the actual commit hash and push result; never claim success without checking. Do not commit or push if the task is only a question or plan, is cancelled, or has no task-related changes."
}

export default function GitCompletionControls({ branch, onChange }: { branch: string; onChange: (branch: string) => void }) {
	const [enabled, setEnabled] = useState(false)
	const [branches, setBranches] = useState<string[]>([])
	const [current, setCurrent] = useState("")
	const [loading, setLoading] = useState(false)
	const [error, setError] = useState("")
	const [refresh, setRefresh] = useState(0)
	useEffect(() => {
		if (!enabled) return
		let cancelled = false
		setLoading(true)
		setError("")
		WorktreeServiceClient.getAvailableBranches(EmptyRequest.create({}))
			.then((result) => {
				if (cancelled) return
				const choices = [...new Set([result.currentBranch, ...result.localBranches, ...result.remoteBranches.filter((name) => name.startsWith("origin/") && name !== "origin/HEAD").map((name) => name.slice(7))])].filter(Boolean)
				setBranches(choices)
				setCurrent(result.currentBranch)
				onChange(choices.includes(result.currentBranch) ? result.currentBranch : choices[0] ?? "")
				if (!choices.length) setError("No Git branches found in this workspace.")
			})
			.catch(() => { if (!cancelled) { setError("Could not load Git branches."); onChange("") } })
			.finally(() => { if (!cancelled) setLoading(false) })
		return () => { cancelled = true }
	}, [enabled, refresh, onChange])
	return (
		<ComposerIconMenu icon="codicon-cloud-upload" label={branch ? `Push to Git when done: origin/${branch}` : "Push to Git when done"} active={enabled && !!branch}>
		<div className="flex flex-wrap items-center gap-2 text-xs">
			<label className="flex cursor-pointer items-center gap-1.5" title="Ask the agent to commit and push task changes after successful verification. Existing command approvals still apply.">
				<input checked={enabled} onChange={(event) => { onChange(""); setEnabled(event.target.checked) }} type="checkbox" />
				<span className="codicon codicon-git-commit" aria-hidden="true" /> Push to Git when done
			</label>
			{enabled && <>
				<select aria-label="Git destination branch on origin" className="min-w-[80px] flex-1 rounded border border-[var(--vscode-widget-border,#666)] bg-[var(--vscode-input-background)] px-1 py-1 text-xs text-[var(--vscode-input-foreground)]" disabled={loading || !branches.length} value={branch} onChange={(event) => onChange(event.target.value)}>
					<option value="">{loading ? "Loading branches..." : "Select origin branch"}</option>
					{branches.map((name) => <option key={name} value={name}>{name}{name === current ? " (current)" : ""}</option>)}
				</select>
				<button aria-label="Refresh Git branches" className="codicon codicon-refresh cursor-pointer bg-transparent border-0 text-description" disabled={loading} onClick={() => { onChange(""); setRefresh((n) => n + 1) }} title="Refresh Git branches" type="button" />
			</>}
			{error && enabled && <span className="text-[var(--vscode-errorForeground)]" role="alert">{error}</span>}
		</div>
		</ComposerIconMenu>
	)
}
