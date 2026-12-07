// Mechanical first-party namespace migration. Run only in an isolated checkout.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const upstream = "fa6a3452b84b64cf6b04c59aebdb42f1386c540a";
const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
const split0 = value => value.split("\0").filter(Boolean);
const tracked = split0(git("ls-files", "-z"));
const upstreamChanges = new Set(split0(git("diff", "--name-only", "--diff-filter=AMRT", "-z", upstream, "HEAD")));
const legal = file => /(?:^|\/)(?:LICENSE|LICENCE|NOTICE|COPYRIGHT|THIRD_PARTY_NOTICES)(?:[._-].*)?$/i.test(file);
const excluded = file => legal(file) || /(?:^|\/)(?:audit-rimeforge-branding|migrate-rimeforge-internals)\.mjs$/.test(file) ||
  file === ".github/workflows/rimeforge-internal-migration.yml" || file === "MODIFIED_FILES.md";
const textFile = file => /\.(?:[cm]?[jt]sx?|jsonc?|jsonl|mdx?|ya?ml|toml|proto|sh|ps1|css|html|xml|svg|lock|txt|rs|go|py|cs|java|kt)$/i.test(file) ||
  /(?:^|\/)(?:Dockerfile|Makefile|\.gitignore|\.vscodeignore|bun\.lock|\.gitattributes)$/.test(file);
const readText = file => {
  if (!fs.existsSync(file) || !fs.lstatSync(file).isFile() || fs.lstatSync(file).isSymbolicLink()) return;
  const bytes = fs.readFileSync(file);
  if (bytes.includes(0)) return;
  try { return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes); } catch { return; }
};
const esc = value => value.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&");
const noticeLine = /(?:copyright|spdx-license-identifier|licensed under|all rights reserved|attribution notice|trademark notice)/i;
const map = new Map();
for (const file of tracked.filter(f => /(?:^|\/)package\.json$/.test(f))) {
  const raw = readText(file);
  if (!raw) continue;
  const pkg = JSON.parse(raw);
  if (typeof pkg.name === "string" && pkg.name.startsWith("@cline/")) {
    const suffix = pkg.name.slice("@cline/".length);
    map.set(pkg.name, "@rimeforge/" + (suffix === "cline-hub" ? "hub" : suffix.replace(/^cline-/, "rimeforge-")));
  }
}
if (!map.has("@cline/core") || !map.has("@cline/shared")) throw new Error("Workspace package discovery failed");
const names = [...map.keys()].sort((a, b) => b.length - a.length);
const packagePattern = new RegExp("(?<![A-Za-z0-9_@-])(?:" + names.map(esc).join("|") + ")(?![A-Za-z0-9_-])", "g");
const moves = new Map([
  ["apps/cline-hub", "apps/rimeforge-hub"],
  ["apps/examples/cline-core-cli-agent", "apps/examples/rimeforge-core-cli-agent"],
  ["apps/vscode/src/sdk/cline-session-factory.ts", "apps/vscode/src/sdk/rimeforge-session-factory.ts"],
  ["apps/vscode/src/sdk/cline-session-factory.test.ts", "apps/vscode/src/sdk/rimeforge-session-factory.test.ts"],
]);
const moved = file => {
  for (const [from, to] of moves) if (file === from || file.startsWith(from + "/")) return to + file.slice(from.length);
  return file;
};
const symbols = new Map([
  ["ClineCommands", "RimeForgeCommands"],
  ["ClineViewIds", "RimeForgeViewIds"],
  ["buildClineSystemPrompt", "buildRimeForgeSystemPrompt"],
  ["ClineSystemPromptOptions", "RimeForgeSystemPromptOptions"],
  ["CLINE_SYSTEM_PROMPT_ACT_MODE", "RIMEFORGE_SYSTEM_PROMPT_ACT_MODE"],
  ["CLINE_SYSTEM_PROMPT_YOLO_MODE", "RIMEFORGE_SYSTEM_PROMPT_YOLO_MODE"],
  ["DEFAULT_CLINE_SYSTEM_PROMPTS", "DEFAULT_RIMEFORGE_SYSTEM_PROMPTS"],
  ["DEFAULT_CLINE_SYSTEM_PROMPT", "DEFAULT_RIMEFORGE_SYSTEM_PROMPT"],
]);
const symbolPattern = new RegExp("\\b(?:" + [...symbols.keys()].map(esc).join("|") + ")\\b", "g");
const changed = new Set();
const retained = [];
for (const file of tracked) {
  if (excluded(file) || !textFile(file)) continue;
  const raw = readText(file);
  if (raw === undefined) continue;
  const result = raw.split(/(?<=\n)/).map(line => {
    if (noticeLine.test(line) && /^\s*(?:\/\/|#|\*|<!--|\/\*)/.test(line)) return line;
    return line.replace(packagePattern, match => map.get(match))
      .replace(symbolPattern, match => symbols.get(match))
      .replace(/apps\/cline-hub(?=\/|["'\s]|$)/g, "apps/rimeforge-hub")
      .replace(/apps\/examples\/cline-core-cli-agent(?=\/|["'\s]|$)/g, "apps/examples/rimeforge-core-cli-agent")
      .replace(/(\.\.?\/)cline-hub(?=\/|["'\s]|$)/g, "$1rimeforge-hub")
      .replace(/\bcline-session-factory(?=[./"'\s]|$)/g, "rimeforge-session-factory");
  }).join("");
  if (raw !== result) {
    fs.writeFileSync(file, result);
    changed.add(file);
  }
}
for (const [from, to] of moves) {
  if (!fs.existsSync(from)) continue;
  if (fs.existsSync(to)) throw new Error("Destination already exists: " + to);
  git("mv", from, to);
}
const header = "// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.";
const noticeFiles = new Set([...upstreamChanges, ...changed].map(moved));
for (const file of noticeFiles) {
  if (excluded(file) || !/\.(?:[cm]?[jt]sx?|rs|go|proto)$/i.test(file) ||
      /(?:^|\/)(?:generated|fixtures|__snapshots__|vendor|node_modules)\//.test(file)) continue;
  const raw = readText(file);
  if (raw === undefined || raw.includes(header) || /@generated|DO NOT EDIT/i.test(raw.slice(0, 500))) continue;
  const bom = raw.startsWith("\uFEFF") ? "\uFEFF" : "";
  const source = raw.slice(bom.length);
  const newline = source.includes("\r\n") ? "\r\n" : "\n";
  const start = source.startsWith("#!") ? source.indexOf("\n") + 1 : 0;
  if (source.startsWith("#!") && !start) continue;
  // Preserve Go build-tag placement and other leading interpreter directives.
  if (file.endsWith(".go") && /^(?:\/\/go:build|\/\/ \+build)/m.test(source.slice(0, 500))) continue;
  fs.writeFileSync(file, bom + source.slice(0, start) + header + newline + source.slice(start));
}
for (const file of tracked) {
  const destination = moved(file);
  if (destination !== file) noticeFiles.add(destination);
}
const inventory = [...noticeFiles].sort();
const manifest = fs.readFileSync("MODIFIED_FILES.md", "utf8");
fs.writeFileSync("MODIFIED_FILES.md", manifest.trimEnd() + "\n\n## Internal namespace migration\n\nFirst-party workspace packages and selected internal paths/symbols were renamed. Commentable modified source files carry a modification notice; the following paths are the accompanying inventory for all affected formats. Existing upstream legal notices remain unchanged. Runtime protocol identifiers and third-party integration names are not mechanically rewritten.\n\n" + inventory.map(file => "- \`" + file + "\`").join("\n") + "\n");
for (const file of tracked.map(moved)) {
  if (excluded(file) || !textFile(file)) continue;
  const raw = readText(file);
  if (raw === undefined) continue;
  const remaining = [...raw.matchAll(new RegExp(packagePattern.source, "g"))].length;
  if (remaining) retained.push({ file, remaining });
}
fs.writeFileSync("rimeforge-namespace-migration.json", JSON.stringify({ packages: Object.fromEntries(map), paths: Object.fromEntries(moves), symbols: Object.fromEntries(symbols), changed: inventory.length, remainingLocalPackageReferences: retained }, null, 2) + "\n");
if (retained.length) throw new Error("Some local workspace package references remain; inspect migration report");
console.log("Renamed " + map.size + " workspace package identities; " + inventory.length + " modified paths in inventory.");
