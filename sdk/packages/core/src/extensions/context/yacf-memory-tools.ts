import { createTool, type AgentTool, zodToJsonSchema } from "@cline/shared";
import { z } from "zod";
import { YacfMemory } from "./yacf-memory";

const schema = z.object({
	op: z.enum(["search", "read", "note", "approach", "propose_graph", "checkpoint", "finish"]),
	query: z.string().optional(),
	scope: z.enum(["all", "task", "repo", "graph", "global"]).optional(),
	id: z.string().optional(),
	offset: z.number().int().nonnegative().optional(),
	chars: z.number().int().positive().optional(),
	label: z.string().max(256).optional(),
	text: z.string().max(8000).optional(),
	outcome: z.enum(["success", "failure", "unknown"]).optional(),
	evidence: z.string().max(1000).optional(),
});

export function createYacfMemoryTool(memory: YacfMemory): AgentTool {
	return createTool<unknown, unknown>({
		name: "context_memory",
		description: "Internal task memory. Search evidence, repo graph, notes and prior approaches; read a record by id/offset; record concise notes, outcomes and evidence; propose graph nodes/edges (applied after verified completion); checkpoint or finish with verification summary. Prefer small relevant excerpts over rereading entire files.",
		inputSchema: zodToJsonSchema(schema),
		executionMode: "sequential",
		retryable: false,
		execute: async (raw) => {
			const input = schema.parse(raw);
			switch (input.op) {
				case "search": return memory.search(input.query ?? "", input.scope);
				case "read": return memory.read(input.id ?? "", input.offset, input.chars);
				case "note": return { id: memory.record("note", input.label ?? "finding", input.text ?? "", undefined, input.evidence) };
				case "approach": return { id: memory.record("approach", input.label ?? "approach", input.text ?? "", input.outcome ?? "unknown", input.evidence) };
				case "propose_graph": return { id: memory.stageGraph(input.label ?? "", input.text ?? ""), staged: true };
				case "checkpoint": return { id: memory.record("checkpoint", input.label ?? "progress", input.text ?? "") };
				case "finish": memory.markVerified(input.text ?? ""); return { staged: true, note: "Consolidation occurs only after runtime completion." };
			}
		},
	});
}
