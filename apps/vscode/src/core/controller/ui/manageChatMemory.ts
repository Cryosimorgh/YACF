// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.

import { randomUUID } from "node:crypto"
import { ChatDigestStore } from "@rimeforge/core"
import { PromptPreparationRequest } from "@shared/proto/rimeforge/models"
import type { Controller } from ".."
import { preparePrompt } from "../models/preparePrompt"

const active = new WeakSet<Controller>()
export async function manageChatMemory(controller: Controller, raw: string) {
	const request = JSON.parse(raw) as { action?: string; id?: string; enabled?: boolean }
	const id = typeof request.id === "string" ? request.id : ""
	if (request.action === "status") return controller.chatMemoryAccess(id)
	if (request.action === "toggle" && typeof request.enabled === "boolean")
		return controller.chatMemoryAccess(id, request.enabled)
	if (request.action !== "digest" || !id) throw Error("Select a chat to digest.")
	if (active.has(controller)) throw Error("A digest is already being generated.")
	active.add(controller)
	try {
		const messages = await controller.chatMemoryHistory(id)
		if (!messages.length) throw Error("This chat has no history.")
		// Process every text message in order; split exceptionally long messages instead of truncating.
		const records = messages.map((m, index) =>
			JSON.stringify({
				index: index + 1,
				ts: m.ts,
				type: m.type,
				kind: m.type === "say" ? m.say : m.ask,
				text: m.text ?? "",
				partial: !!m.partial,
			}),
		)
		const segments: string[] = []
		let chunk = ""
		for (const record of records) {
			for (let offset = 0; offset < record.length; offset += 10000) {
				const piece = record.slice(offset, offset + 10000)
				if (chunk.length + piece.length + 1 > 10000) {
					segments.push(chunk)
					chunk = ""
				}
				chunk += (chunk ? "\n" : "") + piece
			}
		}
		if (chunk) segments.push(chunk)
		if (segments.length > 1000) throw Error("Chat exceeds the digest processing budget; no partial digest was saved.")
		const digests: string[] = []
		for (let i = 0; i < segments.length; i++) {
			const result = await preparePrompt(
				controller,
				PromptPreparationRequest.create({
					action: "digestChunk",
					requestId: randomUUID(),
					draft: "Segment " + (i + 1) + " of " + segments.length + "\n" + segments[i],
				}),
			)
			if (!result.text?.trim()) throw Error("Digest segment was empty; no partial digest was saved.")
			digests.push(result.text)
		}
		const title = messages.find((m) => m.type === "say" && m.say === "task")?.text || "Untitled chat"
		const store = new ChatDigestStore()
		const saved = store.save(id, title, digests, messages.length)
		return {
			enabled: store.enabled(id),
			saved: true,
			savedAt: saved.at,
			directory: store.directory,
			messages: saved.messages,
			segments: digests.length,
		}
	} finally {
		active.delete(controller)
	}
}
