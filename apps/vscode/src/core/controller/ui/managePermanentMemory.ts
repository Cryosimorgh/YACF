import { PermanentMemory } from "@rimeforge/core"
import { HostProvider } from "@/hosts/host-provider"
import { ShowMessageType } from "@/shared/proto/host/window"

export async function managePermanentMemory(raw: string) {
	const input = JSON.parse(raw) as {
		action?: unknown
		category?: unknown
		text?: unknown
		id?: unknown
		query?: unknown
		offset?: unknown
	}
	if (!input || typeof input !== "object") throw Error("Invalid memory request")
	const memory = new PermanentMemory()
	if (input.action === "add") {
		if ((input.category !== "instruction" && input.category !== "fact") || typeof input.text !== "string")
			throw Error("Choose an instruction or fact and enter text.")
		memory.save(input.category, input.text)
	} else if (input.action === "remove") {
		if (typeof input.id !== "string") throw Error("Invalid record ID")
		const answer = await HostProvider.window.showMessage({
			type: ShowMessageType.WARNING,
			message: "Remove this record from permanent memory? Existing chat history is not deleted.",
			options: { modal: true, items: ["Remove"] },
		})
		if (answer.selectedOption === "Remove") memory.forget(input.id)
	} else if (input.action !== "list") throw Error("Unknown memory action")
	const all = memory.list()
	const query = typeof input.query === "string" ? input.query.trim().toLowerCase().slice(0, 300) : ""
	const filtered = all.filter((r) => !query || [r.text, r.label, r.category].some((s) => s.toLowerCase().includes(query)))
	const offset =
		typeof input.offset === "number" && Number.isFinite(input.offset)
			? Math.max(0, Math.min(Math.floor(input.offset), Math.max(0, Math.floor((filtered.length - 1) / 25) * 25)))
			: 0
	const items = filtered
		.slice(offset, offset + 25)
		.map(({ id, text, category, label, at, outcome, evidence }) => ({ id, text, category, label, at, outcome, evidence }))
	return { directory: memory.dir, total: all.length, matched: filtered.length, offset, items }
}
