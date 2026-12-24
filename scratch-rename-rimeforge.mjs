// One-shot rebrand: every "rimeforge" -> "rimeforge" (case-matched) in text files,
// plus rename of file/directory names. Run with: bun scratch-rename-rimeforge.mjs [dry]
import { readdirSync, readFileSync, writeFileSync, renameSync, statSync, lstatSync } from "node:fs";
import { join } from "node:path";

const root = "c:/Manavi/YACF";
const dry = process.argv[2] === "dry";

const SKIP_DIRS = new Set([
	".git",
	"node_modules",
	"out",
	"dist",
	"dist-standalone",
	"build",
	"target",
	"coverage",
	".next",
	".turbo",
	"playwright-report",
]);
// Files never to touch (binary or out-of-scope)
const SKIP_FILES = new Set(["bun.lock"]);
const SKIP_EXTENSIONS = new Set([
	".png", ".jpg", ".jpeg", ".gif", ".ico", ".bmp", ".webp",
	".woff", ".woff2", ".ttf", ".otf", ".eot",
	".exe", ".bin", ".wasm", ".gz", ".br", ".zip", ".asar",
	".node", ".pdf", ".vsix", ".dll", ".so", ".dylib", ".snb",
]);

const RENAMES = [
	["RIMEFORGE", "RIMEFORGE"],
	["Rimeforge", "Rimeforge"],
	["rimeforge", "rimeforge"],
];

function renameName(name) {
	return name.replace(/RIMEFORGE/g, "RIMEFORGE").replace(/Rimeforge/g, "Rimeforge").replace(/rimeforge/g, "rimeforge");
}

const changedFiles = [];
const renamed = [];
const skippedBinary = [];

function walk(dir) {
	let entries;
	try {
		entries = readdirSync(dir, { withFileTypes: true });
	} catch {
		return;
	}
	for (const entry of entries) {
		const full = join(dir, entry.name);
		if (entry.isDirectory()) {
			if (SKIP_DIRS.has(entry.name)) continue;
			walk(full);
		} else if (entry.isFile() || entry.isSymbolicLink()) {
			if (SKIP_FILES.has(entry.name)) continue;
			const ext = full.slice(full.lastIndexOf(".")).toLowerCase();
			if (SKIP_EXTENSIONS.has(ext)) continue;
			let st;
			try {
				st = statSync(full);
			} catch {
				continue;
			}
			if (st.size > 4 * 1024 * 1024) continue;
			let buf;
			try {
				buf = readFileSync(full);
			} catch {
				continue;
			}
			if (buf.length === 0 || buf.includes(0)) {
				skippedBinary.push(full);
				continue;
			}
			let text = buf.toString("utf8");
			if (!/RIMEFORGE|Rimeforge|rimeforge/.test(text)) continue;
			for (const [from, to] of RENAMES) {
				text = text.split(from).join(to);
			}
			changedFiles.push(full);
			if (!dry) writeFileSync(full, text);
		}
	}
}

walk(root);

// Rename files/directories carrying "rimeforge" in their name (deepest first).
if (!dry) {
	const allPaths = [];
	(function collect(dir) {
		let entries;
		try {
			entries = readdirSync(dir, { withFileTypes: true });
		} catch {
			return;
		}
		for (const entry of entries) {
			const full = join(dir, entry.name);
			if (entry.isDirectory()) {
				if (!SKIP_DIRS.has(entry.name)) {
					allPaths.push(full); // directories renamed too (deepest first)
					collect(full);
				}
			} else {
				allPaths.push(full);
			}
		}
	})(root);
	// deepest first so children rename before parents
	allPaths.sort((a, b) => b.length - a.length);
	for (const p of allPaths) {
		if (!/RIMEFORGE|Rimeforge|rimeforge/.test(p)) continue;
		const dir = p.slice(0, p.lastIndexOf("\\"));
		const newName = renameName(p.slice(p.lastIndexOf("\\") + 1));
		if (newName === p.slice(p.lastIndexOf("\\") + 1)) continue;
		try {
			renameSync(p, join(dir, newName));
			renamed.push(`${p} -> ${newName}`);
		} catch (e) {
			renamed.push(`${p} FAILED: ${e.message}`);
		}
	}
}

console.log(`changed files: ${changedFiles.length}`);
console.log(`skipped binary: ${skippedBinary.length}`);
if (!dry) {
	console.log(`renamed: ${renamed.length}`);
	for (const r of renamed) console.log("  " + r);
}
