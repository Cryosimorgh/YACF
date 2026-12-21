// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { execFileSync } from "node:child_process";
import fs from "node:fs";

const root = "apps/vscode/webview-ui/src/";
const files = execFileSync("git", ["ls-files", "-z", "--", root], { encoding: "utf8" }).split("\0").filter(Boolean);
const byLower = new Map();
const failures = [];
const legacyLogo = /ClineLogo(?:White|Variable|Santa)|RimeforgeMark/;
for (const file of files) {
  const lower = file.toLowerCase();
  if (byLower.has(lower) && byLower.get(lower) !== file) failures.push("Case-colliding paths: " + byLower.get(lower) + " / " + file);
  byLower.set(lower, file);
  if (legacyLogo.test(file)) failures.push("Legacy logo path: " + file);
  if (/\.(?:tsx?|jsx?|css|json)$/.test(file)) {
    const source = fs.readFileSync(file, "utf8");
    if (legacyLogo.test(source)) failures.push("Legacy logo reference: " + file);
    for (const match of source.matchAll(/["']([^"'\r\n]*rimeforgemark)["']/gi)) {
      if (!match[1].endsWith("RimeForgeMark")) failures.push("Incorrect mark import casing: " + file + ": " + match[1]);
    }
  }
}
if (!files.includes(root + "assets/RimeForgeMark.tsx")) failures.push("Canonical RimeForgeMark.tsx missing");
if (!files.includes(root + "assets/RimeForgeLogo.tsx")) failures.push("Canonical RimeForgeLogo.tsx missing");
const extension = JSON.parse(fs.readFileSync("apps/vscode/package.json", "utf8"));
const commitIcon = extension.contributes.commands.find(command => command.command === "rimeforge.generateGitCommitMessage")?.icon;
if (!commitIcon || typeof commitIcon !== "object" || !["light", "dark"].every(theme => typeof commitIcon[theme] === "string" && commitIcon[theme].includes("rimeforge-") && fs.existsSync("apps/vscode/" + commitIcon[theme]))) failures.push("Git commit command must use RimeForge icons");
if (failures.length) {
  console.error(failures.join("\n"));
  process.exitCode = 1;
} else {
  console.log("RimeForge asset paths and logo references verified.");
}
