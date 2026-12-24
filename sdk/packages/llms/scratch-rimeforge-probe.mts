// Temporary probe: why does GatewayRegistry fail on provider "rimeforge"?
import { BUILTIN_PROVIDER_REGISTRATIONS } from "./src/providers/builtins-runtime.ts";
import { createGateway } from "./src/providers/gateway.ts";

const ids = BUILTIN_PROVIDER_REGISTRATIONS.map((r) => r.manifest.id);
console.log("registration count:", ids.length);
console.log("has rimeforge:", ids.includes("rimeforge"), "| has rimeforge-pass:", ids.includes("rimeforge-pass"));
const rimeforge = BUILTIN_PROVIDER_REGISTRATIONS.find((r) => r.manifest.id === "rimeforge");
if (rimeforge) {
  console.log("rimeforge manifest:", JSON.stringify({
    defaultModelId: rimeforge.manifest.defaultModelId,
    modelCount: rimeforge.manifest.models?.length,
    family: rimeforge.manifest.family,
    loadProvider: Boolean(rimeforge.loadProvider),
    createProvider: Boolean(rimeforge.createProvider),
  }, null, 2));
}

const gateway = createGateway();
console.log("gateway listProviders has rimeforge:", gateway.listProviders().some((p) => p.id === "rimeforge"));
try {
  const resolved = gateway.resolveModel({ providerId: "rimeforge" });
  console.log("resolveModel OK ->", resolved.model.id);
} catch (error) {
  console.error("resolveModel FAILED:", (error as Error).message);
}
