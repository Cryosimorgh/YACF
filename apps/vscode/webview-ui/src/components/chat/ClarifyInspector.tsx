// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.

import { type Check, FIXTURE_COUNT, family, type Report, type summarize, type Trial } from "@shared/ClarifyBenchmark"
import { ClarifyBenchmarkRequest, type YacfApiProfile, YacfProfileRequest } from "@shared/proto/rimeforge/models"
import { useEffect, useState } from "react"
import { ModelsServiceClient } from "@/services/grpc-client"

type Snapshot = Report & { summary: ReturnType<typeof summarize> }
const button =
	"rounded px-2 py-1 border-0 cursor-pointer bg-[var(--vscode-button-background)] text-[var(--vscode-button-foreground)] disabled:opacity-50"
const field =
	"w-full rounded border border-[var(--vscode-input-border,transparent)] bg-[var(--vscode-input-background)] text-[var(--vscode-input-foreground)] p-1 box-border"
const pct = (v: number | null) => (v === null ? "—" : (v * 100).toFixed(1) + "%")
const checks = (list: Check[] | undefined) =>
	list?.map((check, i) => (
		<div
			className={check.pass ? "text-[var(--vscode-testing-iconPassed,#73c991)]" : "text-[var(--vscode-errorForeground)]"}
			key={i}>
			{check.pass ? "✓" : "✗"} {check.name}
		</div>
	))
function TrialDetails({ trial }: { trial: Trial }) {
	return (
		<div className="grid gap-1">
			<div>Original prompt</div>
			<pre className="whitespace-pre-wrap break-words p-1 bg-[var(--vscode-input-background)]">{trial.original}</pre>
			<div>
				{trial.arm === "raw"
					? "Raw baseline · unchanged"
					: trial.prompt === trial.original
						? "Rewrite returned unchanged"
						: "Processed prompt"}{" "}
				{trial.prompt !== undefined && (
					<span className="text-description">
						({trial.prompt.length - trial.original.length >= 0 ? "+" : ""}
						{trial.prompt.length - trial.original.length} characters)
					</span>
				)}
			</div>
			<pre className="whitespace-pre-wrap break-words p-1 bg-[var(--vscode-input-background)]">
				{trial.prompt ?? "Unavailable"}
			</pre>
			{trial.clarificationNotice && <p>{trial.clarificationNotice}</p>}
			{trial.questions?.length ? (
				<details>
					<summary>Questions left unanswered in the benchmark</summary>
					{trial.questions.map((q) => (
						<p key={q}>{q}</p>
					))}
				</details>
			) : null}
			{trial.finalPrompt && (
				<details>
					<summary>Final task sent to model</summary>
					<pre className="whitespace-pre-wrap break-words">{trial.finalPrompt}</pre>
				</details>
			)}
			{trial.queries && !trial.research && (
				<p>
					GitHub · {trial.queries.projectQuery} | Stack Overflow · {trial.queries.solutionQuery}
				</p>
			)}
			{trial.research && (
				<details>
					<summary>Research evidence</summary>
					{trial.queries && (
						<div>
							GitHub: {trial.queries.projectQuery} · Stack Overflow: {trial.queries.solutionQuery}
						</div>
					)}
					<pre className="whitespace-pre-wrap break-words">{trial.research}</pre>
				</details>
			)}
			<details open>
				<summary>Candidate answer</summary>
				{trial.normalized && <p>Extracted a complete JSON patch from formatted output.</p>}
				{trial.outputIssue && <p>{trial.outputIssue}</p>}
				<pre className="whitespace-pre-wrap break-words">{trial.answer || "No candidate returned"}</pre>
			</details>
			{trial.starter && (
				<details>
					<summary>Starter repository</summary>
					<pre className="whitespace-pre-wrap break-words">{JSON.stringify(trial.starter, null, 2)}</pre>
				</details>
			)}
			{trial.initialAnswer && (
				<details>
					<summary>First attempt (before smoke repair)</summary>
					<pre className="whitespace-pre-wrap break-words">{trial.initialAnswer}</pre>
				</details>
			)}
			{trial.researchError && <p role="alert">Research failed; Clarify-only fallback: {trial.researchError}</p>}
			<b>{trial.fixture === "custom" ? "Custom prompt · judge only" : "Executable assertions"}</b>
			{trial.fixture !== "custom" && !trial.checks.length && <p>Tests did not run. This attempt counts as zero.</p>}
			{checks(trial.checks)}
			<b>Independent intent review</b>
			{checks(trial.fidelity?.checks)}
			<p className="m-0">{trial.fidelity?.explanation ?? "Unavailable"}</p>
			<b>Independent answer review</b>
			{checks(trial.evaluation?.checks)}
			<p className="m-0">{trial.evaluation?.explanation ?? "Unavailable"}</p>
			{(trial.error || trial.judgeError) && (
				<p className="text-[var(--vscode-errorForeground)]">{trial.error ?? trial.judgeError}</p>
			)}
			<details>
				<summary>Individual request usage</summary>
				{trial.calls.map((c, i) => (
					<div key={i}>
						{c.phase}: {c.usage.input ?? "unknown"} input / {c.usage.output ?? "unknown"} output tokens ·{" "}
						{(c.ms / 1000).toFixed(1)}s {c.finishReason}
					</div>
				))}
			</details>
		</div>
	)
}

export default function ClarifyInspector({ defaultOpen = false }: { defaultOpen?: boolean }) {
	const [open, setOpen] = useState(defaultOpen)
	const [profiles, setProfiles] = useState<YacfApiProfile[]>([])
	const [ids, setIds] = useState<string[]>([])
	const [judge, setJudge] = useState("")
	const [strictFamily, setStrictFamily] = useState(false)
	const compatible = (id: string) => {
		const candidate = profiles.find((p) => p.id === id)
		return (
			candidate &&
			!profiles.some(
				(p) =>
					ids.includes(p.id) &&
					(p.modelId.trim().toLowerCase() === candidate.modelId.trim().toLowerCase() ||
						(strictFamily &&
							(!family(p.modelId) ||
								!family(candidate.modelId) ||
								family(p.modelId) === family(candidate.modelId)))),
			)
		)
	}
	const [custom, setCustom] = useState(false)
	const [customPrompt, setCustomPrompt] = useState("")
	const [criteriaText, setCriteria] = useState("")
	const [projectQuery, setProject] = useState("")
	const [solutionQuery, setSolution] = useState("")
	const criteria = criteriaText
		.split("\n")
		.map((t) => t.trim())
		.filter(Boolean)
	const size = custom ? 1 : FIXTURE_COUNT
	const [repeats, setRepeats] = useState(2)
	const [report, setReport] = useState<Snapshot | null>(null)
	const [error, setError] = useState("")
	const [pending, setPending] = useState(false)
	const [selected, setSelected] = useState(0)
	const [audit, setAudit] = useState("")
	const rpc = async (action: string) => {
		const result = await ModelsServiceClient.clarifyBenchmark(
			ClarifyBenchmarkRequest.create({
				action,
				profileIds: ids,
				judgeProfileId: judge,
				repeats,
				...(custom && action === "start" ? { customPrompt, criteria, projectQuery, solutionQuery } : {}),
			}),
		)
		setReport(JSON.parse(result.value))
	}
	useEffect(() => {
		if (!open) return
		let disposed = false
		const poll = async () => {
			try {
				const result = await ModelsServiceClient.clarifyBenchmark(ClarifyBenchmarkRequest.create({ action: "status" }))
				if (!disposed) setReport(JSON.parse(result.value))
			} catch (e) {
				if (!disposed) setError(e instanceof Error ? e.message : "Could not read benchmark")
			}
		}
		void ModelsServiceClient.manageYacfProfiles(YacfProfileRequest.create({ action: "list" }))
			.then((data) => {
				if (!disposed) {
					setProfiles(data.profiles)
					setIds((old) => (old.length ? old : data.activeId ? [data.activeId] : []))
				}
			})
			.catch((e) => {
				if (!disposed) setError(String(e))
			})
		void poll()
		const timer = setInterval(poll, 2500)
		return () => {
			disposed = true
			clearInterval(timer)
		}
	}, [open])
	const running = report?.status === "running"
	const act = async (action: string) => {
		setPending(true)
		setError("")
		try {
			await rpc(action)
			if (action === "start") {
				setSelected(0)
				setAudit("")
			}
		} catch (e) {
			setError(e instanceof Error ? e.message : "Benchmark request failed")
		} finally {
			setPending(false)
		}
	}
	const trial = report?.trials[selected]
	return (
		<div className="mx-3 mb-1 text-xs">
			{!defaultOpen && (
				<button
					aria-expanded={open}
					className="inline-flex items-center gap-1 text-description cursor-pointer border-0 bg-transparent py-1"
					onClick={() => setOpen(!open)}
					type="button">
					<span className="codicon codicon-beaker" /> Clarify benchmark &amp; inspector
				</button>
			)}
			{open && (
				<div className="grid gap-2 border border-[var(--vscode-widget-border,#666)] rounded p-2 ">
					<p className="m-0 text-description">
						Run the built-in coding suite or your own prompt. Raw / generic rewrite / Clarify / Clarify + Research.
						Uses real API tokens and public searches. A different model must judge results. No current chat data is
						sent.
					</p>
					<fieldset className="border-0 p-0 m-0 grid gap-1" disabled={running || pending}>
						<legend>Benchmark task</legend>
						<select
							aria-label="Benchmark task"
							className={field}
							onChange={(e) => setCustom(e.target.value === "custom")}
							value={custom ? "custom" : "suite"}>
							<option value="suite">Built-in coding suite · 5 projects</option>
							<option value="custom">Custom prompt</option>
						</select>
						{custom && (
							<>
								<label>
									Benchmark prompt
									<textarea
										className={field}
										maxLength={24000}
										onChange={(e) => setCustomPrompt(e.target.value)}
										rows={7}
										value={customPrompt}
									/>
								</label>
								<label>
									Judging criteria (one per line)
									<textarea
										className={field}
										onChange={(e) => setCriteria(e.target.value)}
										rows={4}
										value={criteriaText}
									/>
								</label>
								<p>
									Custom runs use independent judging only. Objective and Exact are unavailable. Both models
									receive your prompt. Only the keywords below go to public search services. Omit private
									details.
								</p>
								<label>
									GitHub keywords
									<input
										className={field}
										maxLength={120}
										onChange={(e) => setProject(e.target.value)}
										value={projectQuery}
									/>
								</label>
								<label>
									Stack Overflow keywords
									<input
										className={field}
										maxLength={120}
										onChange={(e) => setSolution(e.target.value)}
										value={solutionQuery}
									/>
								</label>
							</>
						)}
						<b>Tested API profiles (1–3)</b>
						{profiles.map((p) => (
							<label key={p.id}>
								<input
									checked={ids.includes(p.id)}
									disabled={!ids.includes(p.id) && ids.length >= 3}
									onChange={(e) => setIds(e.target.checked ? [...ids, p.id] : ids.filter((id) => id !== p.id))}
									type="checkbox"
								/>{" "}
								{p.name} · {p.modelId}
							</label>
						))}
						<label>
							<input
								checked={strictFamily}
								onChange={(e) => {
									setStrictFamily(e.target.checked)
									setJudge("")
								}}
								type="checkbox"
							/>{" "}
							Require a different recognized judge family (model ID heuristic)
						</label>
						<label>
							Independent judge
							<select className={field} onChange={(e) => setJudge(e.target.value)} value={judge}>
								<option value="">Choose a separate model</option>
								{profiles
									.filter((p) => compatible(p.id))
									.map((p) => (
										<option key={p.id} value={p.id}>
											{p.name} · {p.modelId}
										</option>
									))}
							</select>
						</label>
						<label>
							Repeats
							<select className={field} onChange={(e) => setRepeats(Number(e.target.value))} value={repeats}>
								{[2, 3, 4, 5].map((n) => (
									<option key={n}>{n}</option>
								))}
							</select>
						</label>
					</fieldset>
					<p className="m-0 text-description">
						{ids.length * repeats * size * 4} trials; up to {ids.length * repeats * size * (custom ? 27 : 33)} model
						requests. May take considerable time. Close the inspector to let it continue.
					</p>
					{running ? (
						<button className={button} disabled={pending} onClick={() => void act("cancel")} type="button">
							Cancel benchmark
						</button>
					) : (
						<button
							className={button}
							disabled={
								(custom &&
									(!customPrompt.trim() ||
										!criteria.length ||
										projectQuery.trim().length < 2 ||
										solutionQuery.trim().length < 2)) ||
								pending ||
								!ids.length ||
								!judge ||
								!compatible(judge)
							}
							onClick={() => void act("start")}
							type="button">
							Run benchmark
						</button>
					)}
					{error && (
						<div className="text-[var(--vscode-errorForeground)]" role="alert">
							{error}
						</div>
					)}
					{report && (
						<>
							<div role="status">
								{report.status} · {report.trials.length}/{report.total} trials · Judge: {report.judge}
							</div>
							{(report.status !== "completed" || report.trials.length !== report.total) && (
								<strong>Incomplete run · provisional results only</strong>
							)}
							{report.judgeWarning && <p>{report.judgeWarning}</p>}
							<progress className="w-full" max={report.total} value={report.trials.length} />
							<p className="m-0 text-description">
								Temperature {report.settings.temperature} · output cap {report.settings.outputLimit} tokens per
								request · {report.repeats} repeats
							</p>
							<div className="overflow-x-auto">
								<table className="w-full text-left text-xs">
									<thead>
										<tr>
											{[
												"Model / arm",
												"Trials / failed",
												"Research failures",
												"Objective",
												"Exact",
												"Intent",
												"Judge",
												"Δ vs A",
												"W/T/L",
											].map((x) => (
												<th className="p-1" key={x}>
													{x}
												</th>
											))}
										</tr>
									</thead>
									<tbody>
										{report.summary.map((s) => (
											<tr
												className="border-t border-[var(--vscode-widget-border,#666)]"
												key={s.model + s.arm}>
												<td className="p-1">
													{s.model}
													<br />
													{s.arm}
												</td>
												<td>
													{s.trials}/{s.failures}
												</td>
												<td>
													{s.arm === "clarify+research"
														? `${s.researchFailures ?? 0} (with evidence · exact: ${pct(s.researchExact ?? null)})`
														: "—"}
												</td>
												<td>{pct(s.objective)}</td>
												<td>{pct(s.exact)}</td>
												<td>
													{pct(s.fidelity)} ({s.intentCoverage}/{s.scored})
												</td>
												<td>
													{pct(s.judge)} ({s.answerCoverage}/{s.scored})
												</td>
												<td>{pct(s.pairedDelta)}</td>
												<td>
													{s.wins}/{s.ties}/{s.losses}
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
							<details open>
								<summary>Reliability and cost</summary>
								{report.summary.map((s) => (
									<p key={s.model + s.arm}>
										<b>
											{s.model} · {s.arm}
										</b>{" "}
										· {s.tokensPerSolve ?? "—"} non-judge tokens per exact solve
										{s.arm !== "raw" && (
											<>
												{" "}
												· {s.unchanged} unchanged rewrites · {s.pairs} matched pairs across {s.distinct}{" "}
												tasks · regressions {pct(s.regressionRate)} · 95% Δ interval{" "}
												{s.interval ? s.interval.map(pct).join(" to ") : "unavailable"}
											</>
										)}
									</p>
								))}
								<p>
									Exploratory task bootstrap requires all pairs and at least five tasks. Repeats of a task
									remain grouped. Small suites give uncertain estimates.
								</p>
							</details>
							<details>
								<summary>Token totals and latency</summary>
								{report.summary.map((s) => (
									<div
										className="py-1 border-t border-[var(--vscode-widget-border,#666)]"
										key={s.model + s.arm}>
										<b>
											{s.model} / {s.arm}
										</b>
										{Object.entries(s.tokens).map(([phase, usage]) => (
											<div key={phase}>
												{phase}: {usage.input} in / {usage.output} out ({usage.known}/{usage.calls} calls
												reported usage)
											</div>
										))}
										<div>
											Mean non-judge request time:{" "}
											{s.meanMs === null ? "—" : (s.meanMs / 1000).toFixed(1) + "s"}
										</div>
										<div>Judge errors: {s.judgeFailures}</div>
									</div>
								))}
							</details>
							<p className="m-0 text-description">
								Research scores exclude fallbacks. Costs include all attempts. Missing judge evaluations are
								excluded. Δ compares paired executable checks against Raw. Custom runs have no executable scores.
							</p>
							{trial && (
								<>
									<label>
										Inspect trial
										<select
											className={field}
											onChange={(e) => setSelected(Number(e.target.value))}
											value={selected}>
											{report.trials.map((t, i) => (
												<option key={i} value={i}>
													{t.model} · {t.fixture} · {t.arm} · #{t.repeat}
												</option>
											))}
										</select>
									</label>
									<TrialDetails trial={trial} />
								</>
							)}
							<p>Audit export contains prompts, sources, code and model responses. Review before sharing.</p>
							<button
								className={button}
								onClick={async () => {
									if (audit) {
										setAudit("")
										return
									}
									try {
										const result = await ModelsServiceClient.clarifyBenchmark(
											ClarifyBenchmarkRequest.create({ action: "export" }),
										)
										setAudit(result.value)
									} catch (e) {
										setError(String(e))
									}
								}}
								type="button">
								{audit ? "Hide snapshot" : "Export audit snapshot (JSON)"}
							</button>
							{audit && (
								<textarea
									aria-label="Benchmark JSON report"
									className={field + " h-32"}
									onFocus={(e) => e.target.select()}
									readOnly
									value={audit}
								/>
							)}
						</>
					)}
				</div>
			)}
		</div>
	)
}
