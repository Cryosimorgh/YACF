import type { AgentPlugin } from "@rimeforge/sdk";
import { RIMEFORGE_DEFAULT_MODEL_ID } from "@rimeforge/shared/browser";

export default {
	name: "packaged-backend-smoke",
	manifest: { capabilities: ["commands"] },
	setup(api) {
		if (typeof RIMEFORGE_DEFAULT_MODEL_ID !== "string")
			throw new Error("Missing SDK browser exports");
		api.registerCommand({ name: "packaged-ping", handler: () => "pong" });
	},
} satisfies AgentPlugin;
