import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"

// Inventory first-party tracked files without publishing source contents or secrets.
// Legal notices and actual upstream integration references are reported separately.
const paths = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 })
	.split("\0")
	.filter(Boolean)
const legacy =
	/(?:\brimeforge\b|Rimeforge[A-Z][A-Za-z0-9_]*|RIMEFORGE[A-Z_][A-Z0-9_]*|\brimeforge[A-Z][A-Za-z0-9_]*|@rimeforge\/)/gi
const isText = /\.(?:[cm]?[jt]sx?|mts|cts|jsonc?|jsonl|mdx?|ya?ml|toml|proto|sh|ps1|css|html|xml|svg|lock|txt)$/i
const active = /^(apps\/vscode\/(?:src|webview-ui\/src)\/|sdk\/packages\/(?:core|shared|agents)\/src\/)/
const selfReference =
	/\b(?:You are Rimeforge|Rimeforge ran into|give Rimeforge guidance|Rimeforge wants to|Rimeforge loaded the skill|Rimeforge is having trouble|Rimeforge read|Rimeforge automatically proceeded)\b/
const records = []
const regressions = []
const checked = new Set([
	"apps/vscode/src/sdk/sdk-interaction-coordinator.ts",
	"apps/vscode/src/sdk/rimeforge-session-factory.ts",
	"apps/vscode/webview-ui/src/components/chat/ChatRow.tsx",
	"apps/vscode/webview-ui/src/components/chat/chat-view/components/messages/ToolGroupRenderer.tsx",
	"apps/vscode/src/sdk/vscode-run-commands-tool.ts",
	"sdk/packages/shared/src/prompt/system/act.ts",
	"sdk/packages/shared/src/prompt/system/yolo.ts",
])
for (const file of paths) {
	const legal = /(?:^|\/)(?:LICENSE(?:\.[^/]+)?|NOTICE(?:\.[^/]+)?|THIRD_PARTY_NOTICES(?:\.[^/]+)?)$/i.test(file)
	const test = /(?:\.test\.|\.spec\.|\.stories\.|\/__tests__\/|\/fixtures\/)/.test(file)
	const categories = { legalOrAttribution: 0, externalService: 0, activeSource: 0, tests: 0, other: 0 }
	const locations = []
	const legacyPath = /rimeforge/i.test(file) && !/derimeforge|inrimeforge|rerimeforge/i.test(file)
	if (isText.test(file) || legal || /(?:^|\/)(?:Dockerfile|Makefile|\.gitignore|\.vscodeignore)$/.test(file)) {
		if (!fs.existsSync(file) || !fs.statSync(file).isFile()) continue
		const source = fs.readFileSync(file, "utf8")
		if (source.includes("\0")) continue
		const lines = source.split(/\r?\n/)
		for (let i = 0; i < lines.length; i++) {
			const line = lines[i]
			const count = [...line.matchAll(legacy)].length
			if (!count) continue
			const category =
				legal || /\b(?:copyright|licensed under|fork of|derived from|attribution)\b/i.test(line)
					? "legalOrAttribution"
					: /https?:\/\/[^ \t"'<>]*(?:rimeforge\.|github\.com\/rimeforge\/)|saoudrizwan\.claude-dev/.test(line)
						? "externalService"
						: test
							? "tests"
							: active.test(file)
								? "activeSource"
								: "other"
			categories[category] += count
			if (locations.length < 100) locations.push({ line: i + 1, category, count })
			if (checked.has(file) && selfReference.test(line) && !/^\s*(?:\/\/|\*)/.test(line))
				regressions.push(file + ":" + (i + 1))
		}
	}
	if (legacyPath || Object.values(categories).some(Boolean)) records.push({ file, legacyPath, ...categories, locations })
}
const output = process.argv[2] || "rimeforge-branding-audit.json"
fs.mkdirSync(path.dirname(output), { recursive: true })
fs.writeFileSync(
	output,
	JSON.stringify(
		{
			trackedFiles: paths.length,
			filesWithLegacyReferences: records.length,
			files: records,
			selfIdentityRegressions: regressions,
		},
		null,
		2,
	) + "\n",
)
console.log("Branding audit: " + records.length + " tracked files contain legacy references. Full inventory: " + output)
if (regressions.length) {
	console.error("Reintroduced product identity in migrated sources:\n" + regressions.join("\n"))
	process.exitCode = 1
}
