const { DefaultGateway } = require("./node_modules/@rimeforge/llms/dist/index.js");
const { BUILTIN_PROVIDER_REGISTRATIONS } = require("./node_modules/@rimeforge/llms/dist/index.js");

const gateway = new DefaultGateway();
const providers = gateway.listProviders().map((p) => p.id);
console.log("total providers:", providers.length);
console.log(
  "has rimeforge:",
  providers.includes("rimeforge"),
  "has rimeforge-pass:",
  providers.includes("rimeforge-pass"),
);
try {
  const resolved = gateway.resolveModel({
    providerId: "rimeforge",
    modelId: "rimeforge-free/nemotron-3.5-super-vl",
  });
  console.log("resolved OK:", resolved.model.id, resolved.provider.id);
} catch (err) {
  console.log("resolve FAILED:", err.message);
}
