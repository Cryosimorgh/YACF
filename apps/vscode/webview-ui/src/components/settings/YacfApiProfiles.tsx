import { YacfApiProfile, YacfProfileRequest, type YacfProfileResponse } from "@shared/proto/cline/models"
import { useEffect, useRef, useState } from "react"
import { ModelsServiceClient } from "@/services/grpc-client"

const blank = (): YacfApiProfile => YacfApiProfile.create({ name: "", baseUrl: "http://localhost:11434/v1", modelId: "", contextWindow: 32768, maxTokens: 4096 })
const fieldClass = "w-full p-1 border border-[var(--vscode-input-border)] bg-[var(--vscode-input-background)] text-[var(--vscode-input-foreground)]"
export function YacfApiProfiles() {
	const [data, setData] = useState<YacfProfileResponse>()
	const [draft, setDraft] = useState<YacfApiProfile>()
	const [key, setKey] = useState("")
	const [busy, setBusy] = useState(false)
	const [error, setError] = useState("")
	const pending = useRef(false)
	async function request(action: string, id = "", profile?: YacfApiProfile, apiKey?: string) {
		if (pending.current) return
		pending.current = true
		setBusy(true)
		setError("")
		try {
			const response = await ModelsServiceClient.manageYacfProfiles(YacfProfileRequest.create({ action, id, profile, apiKey }))
			setData(response)
			if (action !== "list") {
				setDraft(undefined)
				setKey("")
			}
		} catch (e) { setError(e instanceof Error ? e.message : "API profile operation failed.") }
		finally { pending.current = false; setBusy(false) }
	}
	useEffect(() => { void request("list") }, [])
	const active = data?.profiles.find(p => p.id === data.activeId)
	const change = <K extends keyof YacfApiProfile,>(field: K, value: YacfApiProfile[K]) => setDraft(d => d ? { ...d, [field]: value } : d)
	return <div className="flex flex-col gap-2">
		<label htmlFor="yacf-api-profile">API profile</label>
		<select id="yacf-api-profile" className={fieldClass} disabled={busy || !!draft} value={data?.activeId ?? ""} onChange={e => void request("activate", e.target.value)}>
			{!active && <option value="" disabled>Select a saved API</option>}
			{data?.profiles.map(p => <option key={p.id} value={p.id}>{p.name} — {p.modelId}</option>)}
		</select>
		{active && <span className="text-xs break-all">{active.baseUrl} · {active.contextWindow.toLocaleString()} context · {active.maxTokens.toLocaleString()} output</span>}
		<div className="flex flex-wrap gap-2">
			<button disabled={busy} onClick={() => { setDraft(blank()); setKey("") }}>Add API</button>
			{active && <button disabled={busy} onClick={() => { setDraft({ ...active }); setKey("") }}>Edit active</button>}
			<button disabled={busy} onClick={() => void request("list")}>Refresh</button>
		</div>
		{data?.profiles.filter(p => p.id !== data.activeId).map(p => <div key={p.id} className="flex justify-between gap-1 text-xs">
			<span className="break-all">{p.name} — {p.baseUrl}</span>
			<button disabled={busy || !!draft} onClick={() => void request("delete", p.id)}>Delete</button>
		</div>)}
		{draft && <div className="flex flex-col gap-2">
			<label>Name<input className={fieldClass} disabled={busy} value={draft.name} onChange={e => change("name", e.target.value)} /></label>
			<label>Base URL<input className={fieldClass} disabled={busy} value={draft.baseUrl} onChange={e => change("baseUrl", e.target.value)} /></label>
			<label>API key<input className={fieldClass} disabled={busy} type="password" autoComplete="off" value={key} placeholder={draft.hasApiKey ? "Saved key (unchanged server only)" : "Key or local dummy key"} onChange={e => setKey(e.target.value)} /></label>
			<label>Model ID<input className={fieldClass} disabled={busy} value={draft.modelId} onChange={e => change("modelId", e.target.value)} /></label>
			<label>Context window<input className={fieldClass} disabled={busy} type="number" min={1024} value={draft.contextWindow} onChange={e => change("contextWindow", Number(e.target.value))} /></label>
			<label>Maximum output tokens<input className={fieldClass} disabled={busy} type="number" min={1} value={draft.maxTokens} onChange={e => change("maxTokens", Number(e.target.value))} /></label>
			<label><input type="checkbox" disabled={busy} checked={draft.supportsVision} onChange={e => change("supportsVision", e.target.checked)} /> Vision support</label>
			<div className="flex gap-2">
				<button disabled={busy} onClick={() => void request("save", draft.id, draft, key || undefined)}>Save and use</button>
				<button disabled={busy} onClick={() => { setDraft(undefined); setKey("") }}>Cancel</button>
			</div>
		</div>}
		<p className="text-xs">Close the current task before switching. Each profile applies to both Plan and Act. Use the server's actual context limit.</p>
		{error && <p role="alert">{error}</p>}
	</div>
}
