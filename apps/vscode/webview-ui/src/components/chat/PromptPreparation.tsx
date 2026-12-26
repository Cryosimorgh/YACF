// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { PromptPreparationRequest } from "@shared/proto/rimeforge/models"
import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { ModelsServiceClient } from "@/services/grpc-client"
import ComposerIconMenu, { menuItemClass, toolbarIconClass } from "./ComposerIconMenu"

const button =
	"inline-flex shrink-0 items-center gap-1 rounded border-0 px-1.5 py-1 bg-transparent text-foreground hover:bg-[var(--vscode-toolbar-hoverBackground)] disabled:opacity-50 cursor-pointer disabled:cursor-default"
const field =
	"w-full box-border rounded border border-[var(--vscode-input-border,transparent)] p-1.5 text-xs bg-[var(--vscode-input-background)] text-[var(--vscode-input-foreground)]"
type Action = "plan" | "research" | "clarify" | "acceptance"
type AcceptanceLevel = "basic" | "thorough" | "adversarial"
const acceptanceOptions = [
	{ value: "basic", label: "Basic", description: "Core behavior and smoke checks" },
	{ value: "thorough", label: "Thorough", description: "Edges, invalid input, integration, regression" },
	{ value: "adversarial", label: "Adversarial", description: "Counterexamples, faults, recovery, compatibility" },
] as const
type Terms = { projectQuery: string; solutionQuery: string }
type Change = { before: string; after: string; notes: string }
const labels = {
	plan: "Planning public searches…",
	research: "Reading sources, comparing approaches and checking risks…",
	clarify: "Clarifying your draft…",
	acceptance: "Generating testable acceptance criteria…",
}

export default function PromptPreparation({
	draft,
	onChange,
	panelTarget,
	overflowTarget,
	onOverflowAction,
}: {
	draft: string
	onChange: (text: string) => void
	panelTarget?: HTMLElement | null
	overflowTarget?: HTMLElement | null
	onOverflowAction?: () => void
}) {
	const active = useRef("")
	const [busy, setBusy] = useState<Action>()
	const [terms, setTerms] = useState<Terms>()
	const [preview, setPreview] = useState<{ action: Action; text: string; level?: AcceptanceLevel }>()
	const [acceptanceLevel, setAcceptanceLevel] = useState<AcceptanceLevel>("thorough")
	const [questions, setQuestions] = useState<string[]>([])
	const [answers, setAnswers] = useState<string[]>([])
	const [notice, setNotice] = useState("")
	const [error, setError] = useState("")
	const [changes, setChanges] = useState<Change[]>([])
	const previous = changes.at(-1)
	const notes = previous?.after === draft ? previous.notes : ""
	const task = notes ? draft.slice(0, -notes.length) : draft
	const taskWithoutAC = task
		.replace(/\n*\[RimeForge AC v1: (?:basic|thorough|adversarial)\][\s\S]*?\[End RimeForge AC\]/g, "")
		.trimEnd()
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

	const run = async (action: Action, clarificationAnswers: { question: string; answer: string }[] = []) => {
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
				PromptPreparationRequest.create({
					action,
					requestId,
					draft: action === "acceptance" || action === "clarify" ? taskWithoutAC : task,
					...(clarificationAnswers.length ? { clarificationAnswers } : {}),
					...(action === "research" ? terms : {}),
					...(action === "acceptance" ? { acceptanceLevel } : {}),
				}),
			)
			if (active.current !== requestId) return
			if (action === "plan") setTerms({ projectQuery: result.projectQuery, solutionQuery: result.solutionQuery })
			else {
				setTerms(undefined)
				setNotice(result.notice ?? "")
				setQuestions(result.questions ?? [])
				if (result.text || result.questions?.length)
					setPreview({
						action,
						text: result.text ?? "",
						...(action === "acceptance" ? { level: acceptanceLevel } : {}),
					})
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
	const answered = questions.flatMap((question, i) => (answers[i]?.trim() ? [{ question, answer: answers[i].trim() }] : []))
	const addition = preview?.text.trim() ?? ""
	const apply = () => {
		if (!preview || !addition || answered.length) return
		const research = preview.action === "research"
		const suffix = research ? "\n\n" + preview.text.trim() : notes
		const acceptance = preview.action === "acceptance"
		const criteria = acceptance
			? "[RimeForge AC v1: " +
				preview.level +
				"]\n" +
				addition +
				"\n\nVerification contract: implement and execute appropriate real tests or end-to-end checks for the criteria after the final change. Do not use a self-authored success message as evidence. Report every AC ID on its own line as AC-01: PASS, FAIL or UNVERIFIED — actual command/result, artifact or blocking reason. Never claim success for an untested or failed criterion. Fix and rerun failed checks where possible. Report any unmet requirements and remaining risks honestly.\n[End RimeForge AC]"
			: addition
		// Clarify replaces only the user task. Generated acceptance contracts and research
		// remain intact and Undo restores the complete original composer text.
		const existingAC = task.match(/\[RimeForge AC v1: (?:basic|thorough|adversarial)\][\s\S]*?\[End RimeForge AC\]/g) ?? []
		const after =
			preview.action === "clarify"
				? [addition, ...existingAC].join("\n\n") + suffix
				: (acceptance ? taskWithoutAC : task) + (research ? "" : "\n\n" + criteria) + suffix
		setChanges((history) => [...history.slice(-4), { before: draft, after, notes: suffix }])
		onChange(after)
		reset()
	}
	const clarifyButton = (
		<button
			aria-label="Clarify"
			className={overflowTarget === undefined ? toolbarIconClass : menuItemClass}
			disabled={!!busy || !task.trim()}
			onClick={() => {
				onOverflowAction?.()
				void run("clarify")
			}}
			title="Clarify · rewrite the prompt for model comprehension"
			type="button">
			<span aria-hidden="true" className="codicon codicon-wand" />
			{overflowTarget !== undefined && <span>Clarify prompt</span>}
		</button>
	)
	return (
		<>
			<div className="inline-flex items-center gap-0.5 shrink-0">
				<button
					aria-label="Research"
					className={toolbarIconClass}
					disabled={!!busy || !task.trim()}
					onClick={() => run("plan")}
					title="Plan searches, compare real projects and solutions, then review the findings"
					type="button">
					<svg
						aria-hidden="true"
						fill="none"
						height="17"
						stroke="currentColor"
						strokeLinecap="round"
						strokeLinejoin="round"
						strokeWidth="1.65"
						viewBox="0 0 24 24"
						width="17">
						<circle cx="10" cy="10" r="8" />
						<path d="M2 10h16M10 2c-5 5-5 11 0 16M10 2c3 3 4.3 6 3.8 9" />
						<circle cx="16.8" cy="16.8" fill="var(--vscode-editor-background)" r="4.1" />
						<path d="m20 20 3 3" />
					</svg>
				</button>
				{overflowTarget === undefined
					? clarifyButton
					: overflowTarget
						? createPortal(clarifyButton, overflowTarget)
						: null}
				<ComposerIconMenu
					active={/\[RimeForge AC v1:/.test(draft)}
					closeWhen={!!busy}
					icon="codicon-checklist"
					label="Acceptance criteria">
					<div className="font-medium">Acceptance criteria</div>
					<p className="m-0 text-description">
						Uses relevant files, tests and project configuration from the open workspace. Bounded excerpts are sent to
						your configured model.
					</p>
					<fieldset className="border-0 m-0 p-0 flex flex-col gap-2" disabled={!!busy}>
						<legend className="text-description mb-2">Verification depth</legend>
						{acceptanceOptions.map((option) => (
							<label className="flex gap-2 items-start cursor-pointer" key={option.value}>
								<input
									checked={acceptanceLevel === option.value}
									name="acceptance-depth"
									onChange={() => setAcceptanceLevel(option.value)}
									type="radio"
									value={option.value}
								/>
								<span>
									<b>{option.label}</b>
									<span className="block text-description">{option.description}</span>
								</span>
							</label>
						))}
					</fieldset>
					<button
						className="rounded border-0 py-1 cursor-pointer bg-[var(--vscode-button-background)] text-[var(--vscode-button-foreground)] disabled:opacity-50"
						disabled={!!busy || !taskWithoutAC.trim()}
						onClick={() => void run("acceptance")}
						type="button">
						Generate criteria
					</button>
				</ComposerIconMenu>
				{previous?.after === draft && !busy && (
					<button
						className={button}
						onClick={() => {
							setChanges(changes.slice(0, -1))
							onChange(previous.before)
						}}
						type="button">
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
								<button className={button + " ml-auto"} onClick={reset} type="button">
									{busy ? "Cancel" : "Dismiss"}
								</button>
							)}
							{busy && (
								<div className="flex items-center gap-1 px-1 text-description" role="status">
									<span aria-hidden className="codicon codicon-loading codicon-modifier-spin" />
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
											onChange={(e) => setTerms({ ...terms, projectQuery: e.target.value })}
											required
											value={terms.projectQuery}
										/>
									</label>
									<label>
										Stack Overflow solutions
										<input
											className={field}
											maxLength={120}
											onChange={(e) => setTerms({ ...terms, solutionQuery: e.target.value })}
											required
											value={terms.solutionQuery}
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
											<span>Answer only what matters, then regenerate the rewrite.</span>
											{questions.map((q, i) => (
												<label key={q}>
													{q}
													<textarea
														className={field}
														onChange={(e) => {
															const copy = [...answers]
															copy[i] = e.target.value
															setAnswers(copy)
														}}
														rows={2}
														maxLength={4000}
														value={answers[i] ?? ""}
													/>
												</label>
											))}
											<button
												className={button}
												onClick={() => {
													setQuestions([])
													setAnswers([])
													if (!preview.text.trim()) reset()
												}}
												type="button">
												Skip questions
											</button>
											<button
												className={button}
												disabled={!answered.length}
												onClick={() => void run("clarify", answered)}
												type="button">
												Rewrite with answers
											</button>
										</>
									)}
									{(preview.action === "research" || preview.text || !questions.length) && (
										<label>
											{preview.action === "research"
												? "Research findings"
												: preview.action === "acceptance"
													? "Acceptance criteria to apply"
													: "Rewritten prompt"}
											<textarea
												className={field + " resize-y"}
												onChange={(e) => setPreview({ ...preview, text: e.target.value })}
												style={{ height: "min(24vh, 190px)" }}
												value={preview.text}
											/>
										</label>
									)}
									<button
										className="rounded border-0 py-1 cursor-pointer bg-[var(--vscode-button-background)] text-[var(--vscode-button-foreground)]"
										disabled={!addition || !!answered.length}
										onClick={apply}
										type="button">
										{preview.action === "research"
											? "Add findings to prompt"
											: preview.action === "acceptance"
												? "Apply acceptance criteria"
												: "Apply rewrite"}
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
