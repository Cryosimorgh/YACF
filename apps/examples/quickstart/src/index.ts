// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { Agent, Llms } from "@rimeforge/sdk";

const agent = new Agent({
	providerId: "rimeforge",
	modelId: Llms.RIMEFORGE_DEFAULT_MODEL_ID,
	apiKey: process.env.RIMEFORGE_API_KEY,
	maxIterations: 1,
});

agent.subscribe((event) => {
	if (event.type === "assistant-text-delta") {
		process.stdout.write(event.text);
	}
});

const result = await agent.run("Explain what an SDK is in two sentences.");
console.log(
	`\n\nDone (${result.iterations} iteration, ${result.usage.outputTokens} output tokens)`,
);
