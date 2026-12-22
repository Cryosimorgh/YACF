// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
"use client";

import { Switch } from "@rimeforge/ui";
import { Cpu, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import {
	deleteYacfProfile,
	saveYacfProfile,
	useYacfProfiles,
	YACF_REASONING_EFFORTS,
	YACF_REASONING_STYLES,
	type YacfRedactedProfile,
} from "@/lib/yacf-profiles";
import { PageFrame, PageHeader } from "../page-layout";

type ProfileDraft = {
	id: string;
	name: string;
	baseUrl: string;
	modelId: string;
	contextWindow: string;
	maxTokens: string;
	supportsVision: boolean;
	reasoningEffort: string;
	reasoningStyle: string;
	apiKey: string;
};

const EMPTY_DRAFT: ProfileDraft = {
	id: "",
	name: "",
	baseUrl: "",
	modelId: "",
	contextWindow: "32768",
	maxTokens: "8192",
	supportsVision: false,
	reasoningEffort: "default",
	reasoningStyle: "native",
	apiKey: "",
};

function fromRedacted(profile: YacfRedactedProfile): ProfileDraft {
	return {
		id: profile.id,
		name: profile.name,
		baseUrl: profile.baseUrl,
		modelId: profile.modelId,
		contextWindow: String(profile.contextWindow),
		maxTokens: String(profile.maxTokens),
		supportsVision: profile.supportsVision,
		reasoningEffort: profile.reasoningEffort,
		reasoningStyle: profile.reasoningStyle,
		// The sidecar reuses the saved key when the base URL is unchanged.
		apiKey: "",
	};
}

function ProfileForm({
	initial,
	existing,
	onCancel,
	onSaved,
}: {
	existing: YacfRedactedProfile | null;
	initial: ProfileDraft;
	onCancel: () => void;
	onSaved: () => void;
}) {
	const [draft, setDraft] = useState<ProfileDraft>(initial);
	const [error, setError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const keyDestinationChanged = existing
		? existing.baseUrl !== draft.baseUrl.trim().replace(/\/+$/, "")
		: true;

	const patch = (update: Partial<ProfileDraft>) => {
		setError(null);
		setDraft((current) => ({ ...current, ...update }));
	};

	const submit = async () => {
		const contextWindow = Number(draft.contextWindow);
		const maxTokens = Number(draft.maxTokens);
		setSaving(true);
		setError(null);
		try {
			await saveYacfProfile({
				id: existing?.id,
				profile: {
					id: draft.id,
					name: draft.name,
					baseUrl: draft.baseUrl,
					modelId: draft.modelId,
					contextWindow,
					maxTokens,
					supportsVision: draft.supportsVision,
					reasoningEffort: draft.reasoningEffort,
					reasoningStyle: draft.reasoningStyle,
				},
				// Only send the key when it was typed; the sidecar keeps the
				// stored key otherwise.
				apiKey: draft.apiKey ? draft.apiKey : undefined,
			});
			onSaved();
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : String(cause));
		} finally {
			setSaving(false);
		}
	};

	return (
		<div className="flex flex-col gap-3 px-4 py-4">
			{error ? (
				<p className="text-xs text-destructive" role="alert">
					{error}
				</p>
			) : null}
			<div className="grid grid-cols-2 gap-3">
				<label className="flex flex-col gap-1">
					<span className="text-xs font-medium text-muted-foreground">
						Profile ID
					</span>
					<Input
						disabled={Boolean(existing)}
						placeholder="my-gpt-server"
						value={draft.id}
						onBlur={(event) => patch({ id: event.target.value })}
						onChange={(event) =>
							patch({
								id: !existing
									? event.target.value.replace(/[^a-z0-9-]+/gi, "-")
									: draft.id,
							})
						}
					/>
				</label>
				<label className="flex flex-col gap-1">
					<span className="text-xs font-medium text-muted-foreground">
						Name
					</span>
					<Input
						placeholder="GPT via Azure"
						value={draft.name}
						onChange={(event) => patch({ name: event.target.value })}
					/>
				</label>
				<label className="col-span-2 flex flex-col gap-1">
					<span className="text-xs font-medium text-muted-foreground">
						API base URL
					</span>
					<Input
						placeholder="https://api.example.com/v1"
						value={draft.baseUrl}
						onChange={(event) =>
							patch({ baseUrl: event.target.value })
						}
					/>
				</label>
				<label className="flex flex-col gap-1">
					<span className="text-xs font-medium text-muted-foreground">
						Model ID
					</span>
					<Input
						placeholder="gpt-4o"
						value={draft.modelId}
						onChange={(event) =>
							patch({ modelId: event.target.value })
						}
					/>
				</label>
				<label className="flex flex-col gap-1">
					<span className="text-xs font-medium text-muted-foreground">
						API key
					</span>
					<Input
						aria-label="API key"
						placeholder={
							keyDestinationChanged || !existing?.hasApiKey
								? "Required"
								: "Leave blank to keep the saved key"
						}
						type="password"
						value={draft.apiKey}
						onChange={(event) => patch({ apiKey: event.target.value })}
					/>
				</label>
				<label className="flex flex-col gap-1">
					<span className="text-xs font-medium text-muted-foreground">
						Context window
					</span>
					<Input
						min={1024}
						value={draft.contextWindow}
						onChange={(event) =>
							patch({ contextWindow: event.target.value })
						}
					/>
				</label>
				<label className="flex flex-col gap-1">
					<span className="text-xs font-medium text-muted-foreground">
						Max output tokens
					</span>
					<Input
						min={1}
						value={draft.maxTokens}
						onChange={(event) =>
							patch({ maxTokens: event.target.value })
						}
					/>
				</label>
				<label className="flex flex-col gap-1">
					<span className="text-xs font-medium text-muted-foreground">
						Reasoning effort
					</span>
					<Select
						onValueChange={(value) =>
							patch({ reasoningEffort: value })
						}
						value={draft.reasoningEffort}
					>
						<SelectTrigger aria-label="Reasoning effort">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{YACF_REASONING_EFFORTS.map((effort) => (
								<SelectItem key={effort} value={effort}>
									{effort}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</label>
				<label className="flex flex-col gap-1">
					<span className="text-xs font-medium text-muted-foreground">
						Reasoning style
					</span>
					<Select
						onValueChange={(value) =>
							patch({ reasoningStyle: value })
						}
						value={draft.reasoningStyle}
					>
						<SelectTrigger aria-label="Reasoning style">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{YACF_REASONING_STYLES.map((style) => (
								<SelectItem key={style} value={style}>
									{style}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</label>
			</div>
			<div className="flex items-center justify-between gap-4">
				<Switch
					aria-label="Supports vision"
					checked={draft.supportsVision}
					onCheckedChange={(checked) =>
						patch({ supportsVision: checked })
					}
				/>
				<span className="text-xs text-muted-foreground">
					Model accepts image input
				</span>
			</div>
			<div className="flex justify-end gap-2">
				<Button onClick={onCancel} type="button" variant="outline">
					Cancel
				</Button>
				<Button disabled={saving} onClick={() => void submit()} type="button">
					{saving ? "Saving..." : "Save profile"}
				</Button>
			</div>
		</div>
	);
}

export function YacfProfilesContent() {
	const { profiles, loading, error, refresh } = useYacfProfiles();
	const [editing, setEditing] = useState<YacfRedactedProfile | null>(null);
	const [creating, setCreating] = useState(false);
	const [deleting, setDeleting] = useState<string | null>(null);

	const list = Object.values(profiles).sort((a, b) =>
		a.name.localeCompare(b.name),
	);

	const remove = async (id: string) => {
		setDeleting(id);
		try {
			await deleteYacfProfile(id);
		} catch {
			// Broadcast will refresh the list; surface failures via error state.
			refresh();
		} finally {
			setDeleting(null);
		}
	};

	const closeForm = () => {
		setEditing(null);
		setCreating(false);
	};

	const openEdit = (profile: YacfRedactedProfile) => {
		setCreating(false);
		setEditing(profile);
	};

	const openCreate = () => {
		setEditing(null);
		setCreating(true);
	};

	return (
		<PageFrame>
			<PageHeader
				actions={
					<Button onClick={openCreate} type="button" variant="outline">
						<Plus className="size-3.5" />
						Add profile
					</Button>
				}
				description="Custom OpenAI-compatible model endpoints with a reasoning-effort override and a reasoning-style prompt preference."
				icon={Cpu}
				title="YACF Profiles"
			/>
			{error ? (
				<p className="px-4 text-sm text-destructive" role="alert">
					Failed to load profiles: {error}
				</p>
			) : null}
			{(creating || editing) && (
				<div className="mx-4 mb-4 rounded-lg border">
					<ProfileForm
						existing={editing}
						initial={editing ? fromRedacted(editing) : EMPTY_DRAFT}
						onCancel={closeForm}
						onSaved={closeForm}
						key={editing?.id ?? "new"}
					/>
				</div>
			)}
			{loading ? (
				<div className="flex h-32 items-center justify-center">
					<p className="text-sm text-muted-foreground">
						Loading profiles...
					</p>
				</div>
			) : list.length === 0 && !creating && !editing ? (
				<div className="flex h-32 flex-col items-center justify-center gap-1">
					<p className="text-sm text-muted-foreground">
						No YACF profiles yet.
					</p>
					<p className="text-xs text-muted-foreground">
						Add one to point RimeForge at a custom OpenAI-compatible
						server.
					</p>
				</div>
			) : (
				<div className="divide-y rounded-lg border">
					{list.map((profile) => (
						<div
							className="flex items-center justify-between gap-6 px-4 py-3"
							key={profile.id}
						>
							<div className="min-w-0">
								<p className="truncate text-sm font-medium">
									{profile.name}
								</p>
								<p className="truncate text-xs text-muted-foreground">
									{profile.baseUrl} · {profile.modelId}
								</p>
								<p className="text-xs text-muted-foreground">
									effort: {profile.reasoningEffort} · style:{" "}
									{profile.reasoningStyle} ·{" "}
									{profile.hasApiKey ? "key stored" : "no key"}
								</p>
							</div>
							<div className="flex shrink-0 items-center gap-2">
								<Button
									disabled={deleting === profile.id}
									onClick={() => openEdit(profile)}
									size="sm"
									type="button"
									variant="outline"
								>
									Edit
								</Button>
								<Button
									disabled={deleting === profile.id}
									onClick={() => void remove(profile.id)}
									size="sm"
									type="button"
									variant="ghost"
								>
									<Trash2 className="size-3.5" />
								</Button>
							</div>
						</div>
					))}
				</div>
			)}
		</PageFrame>
	);
}