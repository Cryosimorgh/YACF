// Scratch: locate image response schema in @openrouter/ai-sdk-provider.
const fs = require("fs");
const path = require("path");
const root =
  "c:/Manavi/YACF/node_modules/.bun/@openrouter+ai-sdk-provider@3.0.0+064da3f719ca8ebd/node_modules/@openrouter/ai-sdk-provider";
function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.name.startsWith(".") || e.name === "node_modules") continue;
    const p = path.join(d, e.name);
    if (e.isDirectory()) {
      walk(p);
    } else if (/\.(js|ts|mjs|cjs)$/.test(e.name)) {
      const lines = fs.readFileSync(p, "utf8").split("\n");
      lines.forEach((line, i) => {
        if (line.includes("b64_json") || line.includes("z.Image") || line.includes("imageResponse")) {
          console.log(p + ":" + (i + 1) + ": " + line.trim().slice(0, 500));
        }
      });
    }
  }
}
walk(root);
