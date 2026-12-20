// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { PromptPreparationRequest } from "@shared/proto/cline/models"
import { createPortal } from "react-dom"
import { toolbarIconClass } from "./ComposerIconMenu"
import { useEffect, useRef, useState } from "react"
import { ModelsServiceClient } from "@/services/grpc-client"

const button =
	"inline-flex shrink-0 items-center gap-1 rounded border-0 px-1.5 py-1 bg-transparent text-foreground hover:bg-[var(--vscode-toolbar-hoverBackground)] disabled:opacity-50 cursor-pointer disabled:cursor-default"
const field =
	"w-full box-border rounded border border-[var(--vscode-input-border,transparent)] p-1.5 text-xs bg-[var(--vscode-input-background)] text-[var(--vscode-input-foreground)]"
type Action = "plan" | "research" | "clarify"
type Terms = { projectQuery: string; solutionQuery: string }
type Change = { before: string; after: string; notes: string }
const labels = {
	plan: "Planning public searches…",
	research: "Reading sources, comparing approaches and checking risks…",
	clarify: "Clarifying your draft…",
}

export default function PromptPreparation({
	draft,
	onChange,
	panelTarget,
}: {
	draft: string
	onChange: (text: string) => void
	panelTarget?: HTMLElement | null
}) {
	const active = useRef("")
	const [busy, setBusy] = useState<Action>()
	const [terms, setTerms] = useState<Terms>()
	const [preview, setPreview] = useState<{ action: Action; text: string }>()
	const [questions, setQuestions] = useState<string[]>([])
	const [answers, setAnswers] = useState<string[]>([])
	const [notice, setNotice] = useState("")
	const [error, setError] = useState("")
	const [changes, setChanges] = useState<Change[]>([])
	const previous = changes.at(-1)
	const notes = previous?.after === draft ? previous.notes : ""
	const task = notes ? draft.slice(0, -notes.length) : draft
	const cancel = () => {
		const requestId = active.current
		active.current = ""
		if (requestId)
			void ModelsServiceClient.preparePrompt(PromptPreparationRequest.create({ action: "cancel", requestId })).catch(
				() => {},
			)
	}
	const reset = () => {
		cancel()
		setError("")
		setNotice("")
		setQuestions([])
		setAnswers([])
		setTerms(undefined)
		setPreview(undefined)
		setBusy(undefined)
	}
	useEffect(() => {
		reset()
		setChanges((history) => (history.at(-1)?.after === draft ? history : []))
		return cancel
	}, [draft])

	const run = async (action: Action) => {
		if (active.current || !task.trim()) return
		const requestId = crypto.randomUUID()
		active.current = requestId
		setBusy(action)
		setError("")
		setNotice("")
		setQuestions([])
		setAnswers([])
		setPreview(undefined)
		if (action !== "research") setTerms(undefined)
		try {
			const result = await ModelsServiceClient.preparePrompt(
				PromptPreparationRequest.create({ action, requestId, draft: task, ...(action === "research" ? terms : {}) }),
			)
			if (active.current !== requestId) return
			if (action === "plan") setTerms({ projectQuery: result.projectQuery, solutionQuery: result.solutionQuery })
			else {
				setTerms(undefined)
				setNotice(result.notice ?? "")
				setQuestions(result.questions ?? [])
				if (result.text || result.questions?.length) setPreview({ action, text: result.text ?? "" })
			}
		} catch (e) {
			if (active.current === requestId) setError(e instanceof Error ? e.message : "Preparation failed. Try again.")
		} finally {
			if (active.current === requestId) {
				active.current = ""
				setBusy(undefined)
			}
		}
	}
	const answered = questions.flatMap((q, i) => (answers[i]?.trim() ? [q + "\n" + answers[i].trim()] : []))
	const addition = [preview?.text.trim(), answered.length ? "[User clarifications]\n" + answered.join("\n\n") : ""]
		.filter(Boolean)
		.join("\n\n")
	const apply = () => {
		if (!preview || !addition) return
		const research = preview.action === "research"
		const suffix = research ? "\n\n" + preview.text.trim() : notes
		const after = task + (research ? "" : "\n\n" + addition) + suffix
		setChanges((history) => [...history.slice(-4), { before: draft, after, notes: suffix }])
		onChange(after)
		reset()
	}
	return (
		<>
			<div className="inline-flex items-center gap-1 shrink-0">
				<button
					className={toolbarIconClass}
					disabled={!!busy || !task.trim()}
					onClick={() => run("plan")}
					aria-label="Research"
					title="Plan searches, compare real projects and solutions, then review the findings"
					type="button">
					<span aria-hidden className="codicon codicon-globe" />
				</button>
				<button
					className={toolbarIconClass}
					disabled={!!busy || !task.trim()}
					onClick={() => run("clarify")}
					aria-label="Clarify"
					title="Clarify · highlight constraints and ask about important gaps"
					type="button">
					<span aria-hidden className="codicon codicon-wand" />
				</button>
				{previous?.after === draft && !busy && (
					<button
						className={button}
						type="button"
						onClick={() => {
							setChanges(changes.slice(0, -1))
							onChange(previous.before)
						}}>
						Undo
					</button>
				)}
			</div>
			{(busy || preview || terms || error || notice) &&
				(panelTarget || panelTarget === undefined) &&
				(() => {
					const panel = (
						<div className="mx-3 mb-1 text-xs">
							{(busy || preview || terms || error || notice) && (
								<button className={button + " ml-auto"} type="button" onClick={reset}>
									{busy ? "Cancel" : "Dismiss"}
								</button>
							)}
							{busy && (
								<div className="flex items-center gap-1 px-1 text-description" role="status">
									<span className="codicon codicon-loading codicon-modifier-spin" aria-hidden />
									{labels[busy]}
								</div>
							)}
							{notice && <p role="status">{notice}</p>}
							{error && (
								<div className="text-[var(--vscode-errorForeground)] break-words" role="alert">
									{error}
								</div>
							)}
							{terms && !busy && (
								<form
									className="grid gap-1 p-1"
									onSubmit={(e) => {
										e.preventDefault()
										void run("research")
									}}>
									<p className="m-0 text-description">
										Check these public searches for private details. Only these terms go to the search
										services.
									</p>
									<label>
										GitHub projects
										<input
											className={field}
											maxLength={120}
											required
											value={terms.projectQuery}
											onChange={(e) => setTerms({ ...terms, projectQuery: e.target.value })}
										/>
									</label>
									<label>
										Stack Overflow solutions
										<input
											className={field}
											maxLength={120}
											required
											value={terms.solutionQuery}
											onChange={(e) => setTerms({ ...terms, solutionQuery: e.target.value })}
										/>
									</label>
									<button
										className="rounded border-0 py-1 cursor-pointer bg-[var(--vscode-button-background)] text-[var(--vscode-button-foreground)]"
										type="submit">
										Search and evaluate
									</button>
								</form>
							)}
							{preview && (
								<div className="grid gap-1 p-1">
									{questions.length > 0 && (
										<>
											<b>Optional questions</b>
											<span>Answer any that matter. Blank answers are omitted.</span>
											{questions.map((q, i) => (
												<label key={q}>
													{q}
													<textarea
														className={field}
														rows={2}
														value={answers[i] ?? ""}
														onChange={(e) => {
															const copy = [...answers]
															copy[i] = e.target.value
															setAnswers(copy)
														}}
													/>
												</label>
											))}
											<button
												className={button}
												type="button"
												onClick={() => {
													setQuestions([])
													setAnswers([])
													if (!preview.text.trim()) reset()
												}}>
												Skip questions
											</button>
										</>
									)}
									{(preview.action === "research" || preview.text || !questions.length) && (
										<label>
											{preview.action === "research" ? "Research findings" : "Clarifications to append"}
											<textarea
												className={field + " resize-y"}
												style={{ height: "min(24vh, 190px)" }}
												value={preview.text}
												onChange={(e) => setPreview({ ...preview, text: e.target.value })}
											/>
										</label>
									)}
									<button
										className="rounded border-0 py-1 cursor-pointer bg-[var(--vscode-button-background)] text-[var(--vscode-button-foreground)]"
										type="button"
										disabled={!addition}
										onClick={apply}>
										{preview.action === "research" ? "Add findings to prompt" : "Append clarifications"}
									</button>
								</div>
							)}
						</div>
					)
					return panelTarget ? createPortal(panel, panelTarget) : panel
				})()}
		</>
	)
}
