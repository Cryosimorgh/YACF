// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { YacfApiProfile, YacfProfileRequest, type YacfProfileResponse } from "@shared/proto/rimeforge/models"
import { VSCodeButton } from "@vscode/webview-ui-toolkit/react"
import { useEffect, useRef, useState } from "react"
import { ModelsServiceClient } from "@/services/grpc-client"

const relayPrefix = "https://rimeforge-relay.invalid/"
const isRelay = (url: string) => url.startsWith(relayPrefix)
const relayAddress = (url: string) => {
	if (!isRelay(url)) return url
	try {
		return decodeURIComponent(url.slice(relayPrefix.length, -3))
	} catch {
		return ""
	}
}
const relayUrl = (origin: string) => relayPrefix + encodeURIComponent(origin) + "/v1"
const blank = (): YacfApiProfile =>
	YacfApiProfile.create({ name: "", baseUrl: "", modelId: "", contextWindow: 32768, maxTokens: 4096 })
const reasoningOptions = [
	{ value: "default", label: "Server default (omit parameter)" },
	{ value: "none", label: "Off" },
	{ value: "low", label: "Low" },
	{ value: "medium", label: "Medium" },
	{ value: "high", label: "High" },
	{ value: "xhigh", label: "Extra high" },
]
const reasoningStyles = [
	{ value: "native", label: "Native (default)" },
	{ value: "compact", label: "Compact" },
	{ value: "symbolic", label: "Symbolic" },
	{ value: "adaptive", label: "Adaptive (experimental)" },
]
const fieldClass =
	"block box-border w-full min-w-0 px-2 py-1.5 border rounded-sm border-[var(--vscode-input-border,var(--vscode-widget-border,#666))] bg-[var(--vscode-input-background)] text-[var(--vscode-input-foreground)] focus:outline focus:outline-1 focus:outline-[var(--vscode-focusBorder)]"
const muted = "text-xs text-[var(--vscode-descriptionForeground)]"
const panel = "flex flex-col gap-3 p-3 border rounded-md border-[var(--vscode-widget-border,#666)]"
export function YacfApiProfiles() {
	const [data, setData] = useState<YacfProfileResponse>()
	const [draft, setDraft] = useState<YacfApiProfile>()
	const [key, setKey] = useState("")
	const [busy, setBusy] = useState(false)
	const [error, setError] = useState("")
	const [models, setModels] = useState<string[]>([])
	const [discovery, setDiscovery] = useState<"idle" | "loading" | "done" | "error">("idle")
	const [discoveryError, setDiscoveryError] = useState("")
	const [reload, setReload] = useState(0)
	const pending = useRef(false)
	const discoverySeq = useRef(0)
	async function request(action: string, id = "", profile?: YacfApiProfile, apiKey?: string) {
		if (pending.current) return
		pending.current = true
		setBusy(true)
		setError("")
		try {
			const response = await ModelsServiceClient.manageYacfProfiles(
				YacfProfileRequest.create({ action, id, profile, apiKey }),
			)
			setData(response)
			if (action !== "list") {
				setDraft(undefined)
				setKey("")
			}
		} catch (e) {
			setError(e instanceof Error ? e.message : "API profile operation failed.")
		} finally {
			pending.current = false
			setBusy(false)
		}
	}
	useEffect(() => {
		void request("list")
	}, [])
	const active = data?.profiles.find((p) => p.id === data.activeId)
	const draftId = draft?.id
	const draftUrl = draft?.baseUrl
	useEffect(() => {
		const seq = ++discoverySeq.current
		setModels([])
		setDiscoveryError("")
		setDiscovery("idle")
		if (draftId === undefined || !draftUrl?.trim()) return
		if (isRelay(draftUrl) && (!relayAddress(draftUrl) || (!key && !draft?.hasApiKey))) return
		try {
			const url = new URL(draftUrl)
			if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) return
		} catch {
			return
		}
		setDiscovery("loading")
		const timer = setTimeout(() => {
			void ModelsServiceClient.manageYacfProfiles(
				YacfProfileRequest.create({
					action: "discover",
					profile: YacfApiProfile.create({ id: draftId, baseUrl: draftUrl }),
					apiKey: key || undefined,
				}),
			)
				.then((response) => {
					if (seq !== discoverySeq.current) return
					const ids = response.discoveredModelIds
					setModels(ids)
					setDiscovery("done")
					if (ids.length === 1) {
						setDraft((d) =>
							d && d.id === draftId && d.baseUrl === draftUrl && !d.modelId
								? {
										...d,
										modelId: ids[0],
										name: d.name || ids[0],
									}
								: d,
						)
					}
				})
				.catch((e) => {
					if (seq !== discoverySeq.current) return
					setDiscovery("error")
					setDiscoveryError(e instanceof Error ? e.message : "Model discovery failed.")
				})
		}, 600)
		return () => {
			clearTimeout(timer)
			++discoverySeq.current
		}
	}, [draftId, draftUrl, key, reload])
	const change = <K extends keyof YacfApiProfile>(field: K, value: YacfApiProfile[K]) =>
		setDraft((d) => (d ? { ...d, [field]: value } : d))
	const pickModel = (modelId: string) => setDraft((d) => (d ? { ...d, modelId, name: d.name || modelId } : d))
	const edit = (p: YacfApiProfile) => {
		setError("")
		setDraft({ ...p })
		setKey("")
	}
	const buttonStyle = { minWidth: "86px" }
	return (
		<div className="flex flex-col gap-3">
			<section className={panel}>
				<div className="flex flex-wrap items-center justify-between gap-2">
					<span className="font-semibold">API profiles</span>
					<VSCodeButton appearance="primary" disabled={busy || !!draft} onClick={() => edit(blank())}>
						<span className="codicon codicon-add" slot="start" />
						Add API
					</VSCodeButton>
				</div>
				<label className="flex flex-col gap-1" htmlFor="yacf-api-profile">
					Active profile
					<select
						className={fieldClass}
						disabled={busy || !!draft}
						id="yacf-api-profile"
						onChange={(e) => void request("activate", e.target.value)}
						value={data?.activeId ?? ""}>
						{!active && (
							<option disabled value="">
								Select a saved API
							</option>
						)}
						{data?.profiles.map((p) => (
							<option key={p.id} value={p.id}>
								{p.name} — {p.modelId}
							</option>
						))}
					</select>
				</label>
				{active && (
					<div className="flex flex-col gap-1">
						<span className="text-xs font-semibold break-all">{active.modelId}</span>
						<span className={muted + " break-all"}>
							{isRelay(active.baseUrl) ? "Via relay: " + relayAddress(active.baseUrl) : active.baseUrl}
						</span>
						<span className={muted}>
							{active.contextWindow.toLocaleString()} context · {active.maxTokens.toLocaleString()} output
						</span>
						<span className={muted}>
							Reasoning:{" "}
							{reasoningOptions.find((option) => option.value === (active.reasoningEffort || "default"))?.label ??
								"Server default"}
						</span>
						<span className={muted}>
							Style:{" "}
							{reasoningStyles.find((option) => option.value === (active.reasoningStyle || "native"))?.label ??
								"Native"}
						</span>
					</div>
				)}
				<div className="flex flex-wrap gap-2">
					{active && (
						<VSCodeButton
							appearance="secondary"
							disabled={busy || !!draft}
							onClick={() => edit(active)}
							style={buttonStyle}>
							Edit active
						</VSCodeButton>
					)}
					<VSCodeButton
						appearance="secondary"
						disabled={busy || !!draft}
						onClick={() => void request("list")}
						style={buttonStyle}>
						Refresh
					</VSCodeButton>
				</div>
				{data?.profiles
					.filter((p) => p.id !== data.activeId)
					.map((p) => (
						<div
							className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--vscode-widget-border,#666)] pt-2"
							key={p.id}>
							<div className="min-w-0 flex-1">
								<div className="font-medium break-all">{p.name}</div>
								<div className={muted + " break-all"}>
									{isRelay(p.baseUrl) ? "Via relay: " + relayAddress(p.baseUrl) : p.baseUrl}
								</div>
							</div>
							<div className="flex gap-2">
								<VSCodeButton appearance="secondary" disabled={busy || !!draft} onClick={() => edit(p)}>
									Edit
								</VSCodeButton>
								<VSCodeButton
									appearance="secondary"
									disabled={busy || !!draft}
									onClick={() => void request("delete", p.id)}>
									Delete
								</VSCodeButton>
							</div>
						</div>
					))}
			</section>
			{draft && (
				<section className={panel}>
					<div className="font-semibold">{draft.id ? "Edit API profile" : "New API profile"}</div>
					<label className="flex flex-col gap-1">
						Connection method
						<select
							className={fieldClass}
							disabled={busy}
							value={isRelay(draft.baseUrl) ? "relay" : "direct"}
							onChange={(e) => {
								++discoverySeq.current
								setModels([])
								setKey("")
								setDraft({
									...draft,
									baseUrl: e.target.value === "relay" ? relayUrl("") : "",
									modelId: "",
									hasApiKey: false,
								})
							}}>
							<option value="direct">Direct API</option>
							<option value="relay">Through RimeForge relay</option>
						</select>
					</label>
					<label className="flex flex-col gap-1">
						{isRelay(draft.baseUrl) ? "Relay server URL" : "Base URL"}
						<input
							className={fieldClass}
							disabled={busy}
							onChange={(e) => {
								++discoverySeq.current
								setModels([])
								setKey("")
								setDraft((d) =>
									d
										? {
												...d,
												baseUrl: isRelay(d.baseUrl) ? relayUrl(e.target.value) : e.target.value,
												modelId: "",
												hasApiKey:
													d.hasApiKey &&
													(isRelay(d.baseUrl)
														? relayUrl(e.target.value)
														: e.target.value.trim().replace(/\/+$/, "")) ===
														data?.profiles.find((p) => p.id === d.id)?.baseUrl,
											}
										: d,
								)
							}}
							placeholder={isRelay(draft.baseUrl) ? "https://relay.example:8789" : "http://192.168.1.10:8000/v1"}
							value={relayAddress(draft.baseUrl)}
						/>
					</label>
					<label className="flex flex-col gap-1">
						{isRelay(draft.baseUrl) ? "Client pairing credentials (JSON)" : "API key"}
						<input
							autoComplete="off"
							className={fieldClass}
							disabled={busy}
							onChange={(e) => {
								++discoverySeq.current
								setModels([])
								setKey(e.target.value)
							}}
							placeholder={
								draft.hasApiKey
									? "Saved credentials (unchanged server only)"
									: isRelay(draft.baseUrl)
										? "Paste client pairing JSON"
										: "Key or local dummy key"
							}
							type="password"
							value={key}
						/>
					</label>
					{isRelay(draft.baseUrl) && (
						<p className={muted}>
							Use the client pairing JSON generated on the model PC. No exposed model URL or local proxy is needed.
						</p>
					)}
					<div className="flex flex-col gap-1">
						<div className="flex items-center justify-between gap-2">
							<label htmlFor="yacf-discovered-model">Model ID</label>
							<VSCodeButton
								appearance="secondary"
								disabled={busy || discovery === "loading" || !relayAddress(draft.baseUrl).trim()}
								onClick={() => setReload((n) => n + 1)}>
								Find models
							</VSCodeButton>
						</div>
						{models.length > 0 && (
							<select
								aria-label="Discovered models"
								className={fieldClass}
								disabled={busy}
								id="yacf-discovered-model"
								onChange={(e) => {
									if (e.target.value) pickModel(e.target.value)
								}}
								value={models.includes(draft.modelId) ? draft.modelId : ""}>
								<option disabled value="">
									Choose a model ({models.length} found)
								</option>
								{models.map((id) => (
									<option key={id} value={id}>
										{id}
									</option>
								))}
							</select>
						)}
						<input
							aria-label="Model ID (manual)"
							className={fieldClass}
							disabled={busy}
							onChange={(e) => change("modelId", e.target.value)}
							placeholder="Enter model ID manually"
							value={draft.modelId}
						/>
						{discovery === "loading" && (
							<span className={muted} role="status">
								Discovering models…
							</span>
						)}
						{discovery === "done" && (
							<span className={muted} role="status">
								{models.length
									? `${models.length} model(s) found`
									: "Server returned no models. Enter an ID manually."}
							</span>
						)}
						{discovery === "error" && (
							<span className="text-xs text-[var(--vscode-errorForeground)]" role="alert">
								{discoveryError} You can enter a model ID manually.
							</span>
						)}
					</div>
					<label className="flex flex-col gap-1">
						Profile name
						<input
							className={fieldClass}
							disabled={busy}
							onChange={(e) => change("name", e.target.value)}
							placeholder="Defaults to the model ID"
							value={draft.name}
						/>
					</label>
					<div className="grid grid-cols-2 gap-2">
						<label className="flex flex-col gap-1">
							Context window
							<input
								className={fieldClass}
								disabled={busy}
								min={1024}
								onChange={(e) => change("contextWindow", Number(e.target.value))}
								type="number"
								value={draft.contextWindow}
							/>
						</label>
						<label className="flex flex-col gap-1">
							Max output tokens
							<input
								className={fieldClass}
								disabled={busy}
								min={1}
								onChange={(e) => change("maxTokens", Number(e.target.value))}
								type="number"
								value={draft.maxTokens}
							/>
						</label>
					</div>
					<label className="flex flex-col gap-1">
						Reasoning effort
						<select
							className={fieldClass}
							disabled={busy}
							onChange={(e) => change("reasoningEffort", e.target.value)}
							value={draft.reasoningEffort || "default"}>
							{reasoningOptions.map((option) => (
								<option key={option.value} value={option.value}>
									{option.label}
								</option>
							))}
						</select>
						<span className={muted}>
							Use server default if your model does not accept reasoning_effort. Available levels depend on the
							endpoint.
						</span>
					</label>
					<label className="flex flex-col gap-1">
						Reasoning style
						<select
							className={fieldClass}
							disabled={busy}
							onChange={(e) => change("reasoningStyle", e.target.value)}
							value={draft.reasoningStyle || "native"}>
							{reasoningStyles.map((option) => (
								<option key={option.value} value={option.value}>
									{option.label}
								</option>
							))}
						</select>
						<span className={muted}>
							Experimental prompt preference, not a tokenizer or model modification. Adaptive expands reasoning when
							needed. Token savings and accuracy depend on the model.
						</span>
					</label>
					<label className="flex items-center gap-2">
						<input
							checked={draft.supportsVision}
							disabled={busy}
							onChange={(e) => change("supportsVision", e.target.checked)}
							type="checkbox"
						/>{" "}
						Vision support
					</label>
					<div className="flex gap-2 pt-2 border-t border-[var(--vscode-widget-border,#666)]">
						<VSCodeButton
							appearance="primary"
							disabled={
								busy ||
								!draft.modelId.trim() ||
								!relayAddress(draft.baseUrl).trim() ||
								(isRelay(draft.baseUrl) && !key && !draft.hasApiKey)
							}
							onClick={() =>
								void request(
									"save",
									draft.id,
									{ ...draft, name: draft.name.trim() || draft.modelId.trim() },
									key || undefined,
								)
							}
							style={buttonStyle}>
							Save and use
						</VSCodeButton>
						<VSCodeButton
							appearance="secondary"
							disabled={busy}
							onClick={() => {
								setDraft(undefined)
								setKey("")
								setError("")
							}}
							style={buttonStyle}>
							Cancel
						</VSCodeButton>
					</div>
				</section>
			)}
			<p className={muted}>
				Switch models within this chat. Changes apply when the active turn and queued prompts are idle; conversation
				history is retained. Each profile applies to both Plan and Act. Use the server’s actual context limit.
			</p>
			{error && (
				<p className="text-[var(--vscode-errorForeground)]" role="alert">
					{error}
				</p>
			)}
		</div>
	)
}
