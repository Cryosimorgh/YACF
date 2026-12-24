// Repro: dist gateway + rimeforge providerConfig + createAgentModel
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const llms = require("./dist/index.js");

const gw = new llms.DefaultGateway({
	providerConfigs: [
		{
			providerId: "rimeforge",
			apiKey: "test",
			baseUrl: "https://api.rimeforge.bot/api/v1",
		},
	],
});
const ids = gw.listProviders().map((p) => p.id);
console.log("providers:", ids.length, "| has rimeforge:", ids.includes("rimeforge"), "| has rimeforge-pass:", ids.includes("rimeforge-pass"));
try {
	gw.createAgentModel({
		providerId: "rimeforge",
		modelId: "rimeforge-free/nemotron-3.5-super-vl",
	});
	console.log("createAgentModel OK");
} catch (error) {
	console.log("createAgentModel FAILED:", error.message);
}
