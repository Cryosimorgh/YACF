const fs = require("fs");
const s = fs.readFileSync("sdk/packages/llms/dist/index.js", "utf8");
s.split("\n").forEach((l, n) => {
  if (
    /Unknown or disabled|createRimeforgeLikeSpec|BUILTIN_PROVIDER_MANIFESTS_BY_ID|createRimeforgeProviderModule|vendors\/rimeforge|vendors\/ai-sdk/.test(
      l
    )
  ) {
    console.log("line", n + 1, l.trim().slice(0, 220));
  }
});
