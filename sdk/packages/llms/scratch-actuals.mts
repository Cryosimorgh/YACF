// Scratch: print actual composeAiSdkProviderOptions output for failing test cases.
import type {
	GatewayProviderContext,
	GatewayStreamRequest,
} from "@rimeforge/shared";
import { composeAiSdkProviderOptions } from "./src/providers/routing/provider-options";
import { toProviderOptionsKey } from "./src/providers/routing/utils";

type RequestOverrides = Partial<GatewayStreamRequest> & {
	providerId: string;
	modelId: string;
};

function makeContext(
	providerId: string,
	modelId: string,
	extra?: Partial<GatewayProviderContext["model"]> & {
		family?: string;
	},
): GatewayProviderContext {
	const modelMetadata = extra?.family
		? { family: extra.family }
		: undefined;
	return {
		provider: {
			id: providerId,
			name: providerId,
			defaultModelId: modelId,
			models: [{ id: modelId, name: modelId, providerId, capabilities: ["text"] }],
		},
		model: {
			id: modelId,
			name: modelId,
			providerId,
			maxOutputTokens: extra?.maxOutputTokens,
			contextWindow: extra?.contextWindow,
			reasoningOptions: extra?.reasoningOptions,
			capabilities: extra?.capabilities,
			metadata: modelMetadata,
		},
		config: { providerId },
	};
}

function makeRequest(overrides: RequestOverrides): GatewayStreamRequest {
	return {
		providerId: overrides.providerId,
		modelId: overrides.modelId,
		messages: [
			{
				id: "msg-1",
				role: "user",
				content: [{ type: "text", text: "hi" }],
				createdAt: 0,
			},
		],
		reasoning: overrides.reasoning,
	};
}

const cases: Array<{ label: string; request: RequestOverrides; context?: { providerId?: string; modelId?: string; family?: string; capabilities?: GatewayProviderContext["model"]["capabilities"] } }> = [
	{ label: "GLM disabled (L1165/L1190)", request: { providerId: "openrouter", modelId: "z-ai/glm-4.7", reasoning: { enabled: false } } },
	{ label: "Kimi K2.6 disabled (L1242/L1312)", request: { providerId: "openrouter", modelId: "moonshotai/kimi-k2.6", reasoning: { enabled: false } }, context: { family: "kimi-k2.6" } },
	{ label: "generic gpt-5.4 disabled (L1271)", request: { providerId: "openrouter", modelId: "gpt-5.4", reasoning: { enabled: false } } },
	{ label: "Kimi K2.5 disabled (L1290)", request: { providerId: "openrouter", modelId: "moonshotai/kimi-k2.5", reasoning: { enabled: false } }, context: { family: "kimi-k2.5" } },
	{ label: "MiniMax M3 disabled (L1745)", request: { providerId: "openrouter", modelId: "minimax/minimax-m3", reasoning: { enabled: false } }, context: { family: "minimax", capabilities: ["reasoning"] } },
];

for (const c of cases) {
	const context = makeContext(
		c.request.providerId,
		c.request.modelId,
		{
			family: c.context?.family,
			capabilities: c.context?.capabilities as never,
		},
	);
	const result = composeAiSdkProviderOptions(makeRequest(c.request), context);
	console.log(`=== ${c.label} (targetKey=${toProviderOptionsKey(c.request.providerId)})`);
	console.log(JSON.stringify(result, null, 2));
}
