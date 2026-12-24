// Temporary probe: does the BUILT dist expose the rimeforge provider registration?
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const llms = require("./dist/index.js");
const reg = llms.BUILTIN_PROVIDER_REGISTRATIONS ?? [];
console.log("dist registration count:", reg.length);
console.log("has rimeforge:", reg.some((r) => r.manifest.id === "rimeforge"));
console.log("has rimeforge-pass:", reg.some((r) => r.manifest.id === "rimeforge-pass"));
const gw = llms.createGateway ? llms.createGateway() : null;
if (gw) {
  const ids = gw.listProviders().map((p) => p.id);
  console.log("gateway providers:", ids.length, "| has rimeforge:", ids.includes("rimeforge"));
}
