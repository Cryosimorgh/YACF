import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { setTimeout as delay } from "node:timers/promises";
import { UNITY_BRIDGE_SOURCE, UNITY_BRIDGE_ASMDEF } from "./unity-live-bridge";

const exec = promisify(execFile);
export type EditorState = "open" | "closed" | "unknown";
type ProcessRow = { name?: string; command?: string };
function canonical(value: string) {
	const resolved = path.resolve(value);
	let normalized: string;
	try { normalized = fs.realpathSync(resolved).replace(/\\/g, "/"); }
	catch { normalized = resolved.replace(/\\/g, "/"); }
	return process.platform === "win32" ? normalized.toLowerCase() : normalized;
}

/** A leftover lock file is not proof of a live editor. Match actual processes. */
export function classifyEditorProcesses(root: string, rows: ProcessRow[], lock: boolean): EditorState {
	let unknown = false;
	for (const row of rows) {
		const name = row.name?.trim() ?? "";
		if (!/^(?:Unity(?:\.exe)?|.*[/\\]Unity(?:\.exe)?)$/i.test(name)) continue;
		if (!row.command) { unknown = true; continue; }
		const project = /(?:^|\s)-projectPath\s+(?:"([^"]+)"|'([^']+)'|(.+?)(?=\s+-[A-Za-z]|$))/i.exec(row.command);
		if (!project) { unknown = true; continue; }
		if (canonical(project[1] ?? project[2] ?? project[3]!) === canonical(root)) return "open";
	}
	return unknown && lock ? "unknown" : "closed";
}
export async function probeUnityEditor(root: string): Promise<EditorState> {
	const lock = fs.existsSync(path.join(root, "Temp", "UnityLockfile"));
	try {
		if (process.platform === "win32") {
			const { stdout } = await exec("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
				"Get-CimInstance Win32_Process -Filter \"Name='Unity.exe'\" | Select-Object Name,CommandLine | ConvertTo-Json -Compress"],
				{ timeout: 8000, windowsHide: true, maxBuffer: 1024 * 1024 });
			const parsed = stdout.trim() ? JSON.parse(stdout) : [];
			const rows = (Array.isArray(parsed) ? parsed : [parsed]).map((p: {Name?: string; CommandLine?: string}) => ({ name: p.Name, command: p.CommandLine }));
			return classifyEditorProcesses(root, rows, lock);
		}
		const { stdout } = await exec("ps", ["-axo", "pid=,comm="], { timeout: 8000, maxBuffer: 4 * 1024 * 1024 });
		const candidates = stdout.split("\n").flatMap(line => {
			const match = /^\s*(\d+)\s+(.+?)\s*$/.exec(line);
			return match && /^(?:Unity(?:\.exe)?|.*[/\\]Unity(?:\.exe)?)$/i.test(match[2]!) ? [{ pid: match[1]!, name: match[2]! }] : [];
		});
		const rows = await Promise.all(candidates.map(async row => {
			try {
				const { stdout } = await exec("ps", ["-p", row.pid, "-o", "args="], { timeout: 3000, maxBuffer: 1024 * 1024 });
				return { name: row.name, command: stdout.trim() };
			} catch { return { name: row.name }; }
		}));
		return classifyEditorProcesses(root, rows, lock);
	} catch { return lock ? "unknown" : "closed"; }
}

export const BRIDGE_RELATIVE_DIR = path.join("Assets", "Editor", "RimeForgeVerification");
function installBridge(root: string): boolean {
	const dir = path.join(root, BRIDGE_RELATIVE_DIR);
	fs.mkdirSync(dir, { recursive: true });
	let installed = false;
	const entries = [["RimeForge.UnityVerification.Editor.asmdef", UNITY_BRIDGE_ASMDEF], ["CompileBridge.cs", UNITY_BRIDGE_SOURCE]] as const;
	const normalize = (text: string) => text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
	// Validate both before adding either, and never replace an existing file.
	for (const [file, contents] of entries) {
		const dest = path.join(dir, file);
		if (fs.existsSync(dest) && normalize(fs.readFileSync(dest, "utf8")) !== normalize(contents)) {
			throw new Error("Existing Unity verification bridge differs; refusing to overwrite user files: " + dest);
		}
	}
	for (const [file, contents] of entries) {
		const dest = path.join(dir, file);
		try { fs.writeFileSync(dest, contents, { flag: "wx" }); installed = true; }
		catch (e) {
			if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
			if (normalize(fs.readFileSync(dest, "utf8")) !== normalize(contents)) throw new Error("Existing Unity verification bridge differs; refusing to overwrite user files: " + dest);
		}
	}
	return installed;
}

// During first-time bootstrap, other compile errors may prevent Unity from
// loading any new editor assembly. Fresh, project-matched log errors can
// still be returned as diagnostics; they can never establish a passing check.
function logSnapshot(root: string) {
	const file = process.platform === "win32" ? path.join(process.env.LOCALAPPDATA ?? "", "Unity", "Editor", "Editor.log") :
		process.platform === "darwin" ? path.join(os.homedir(), "Library/Logs/Unity/Editor.log") :
		path.join(os.homedir(), ".config/unity3d/Editor.log");
	try {
		const stat = fs.statSync(file);
		const fd = fs.openSync(file, "r");
		try {
			const head = Buffer.alloc(Math.min(stat.size, 65536));
			fs.readSync(fd, head, 0, head.length, 0);
			const text = head.toString("utf8").replace(/\\/g, "/").toLowerCase();
			if (!text.includes(canonical(root).toLowerCase())) return undefined;
			return { file, size: stat.size, ino: stat.ino };
		} finally { fs.closeSync(fd); }
	} catch { return undefined; }
}
function freshCompilerErrors(snapshot: ReturnType<typeof logSnapshot>): string {
	if (!snapshot) return "";
	try {
		const stat = fs.statSync(snapshot.file);
		const length = stat.size - snapshot.size;
		if (stat.ino !== snapshot.ino || length <= 0 || length > 16 * 1024 * 1024) return "";
		const fd = fs.openSync(snapshot.file, "r");
		try {
			const data = Buffer.alloc(length);
			fs.readSync(fd, data, 0, length, snapshot.size);
			return data.toString("utf8").split(/\r?\n/).filter(line => /\berror\s+CS\d+\b/i.test(line)).slice(0, 20).join("\n").slice(0, 6000);
		} finally { fs.closeSync(fd); }
	} catch { return ""; }
}

export type LiveResult = { status: "passed" | "failed" | "closed"; detail: string };
export interface LiveOptions {
	signal?: AbortSignal;
	probe?: (root: string) => Promise<EditorState>;
	timeoutMs?: number;
	pollMs?: number;
}

/** Each request is a fresh nonce. Never consume pre-existing or unrelated results. */
export async function verifyLiveUnity(root: string, options: LiveOptions = {}): Promise<LiveResult> {
	const { signal, probe = probeUnityEditor, timeoutMs = 14 * 60_000, pollMs = 500 } = options;
	const nonce = randomUUID().replace(/-/g, "");
	const dir = path.join(root, "Library", "RimeForgeVerification");
	const request = path.join(dir, nonce + ".request");
	const result = path.join(dir, nonce + ".result");
	const ack = path.join(dir, nonce + ".ack");
	const heartbeat = path.join(dir, "heartbeat");
	signal?.throwIfAborted();
	let installed = false;
	const snapshot = logSnapshot(root);
	try {
		installed = installBridge(root);
		fs.mkdirSync(dir, { recursive: true });
		fs.writeFileSync(request, "", { flag: "wx" });
		const requestedAt = Date.now();
		const deadline = requestedAt + timeoutMs;
		const bootstrapDeadline = Date.now() + Math.min(timeoutMs, 3 * 60_000);
		let nextProbe = 0;
		let bridgeSeen = false;
		while (Date.now() < deadline) {
			signal?.throwIfAborted();
			if (fs.existsSync(result)) {
				const stat = fs.lstatSync(result);
				if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 256 * 1024) throw new Error("Invalid live Unity result file.");
				const reply = JSON.parse(fs.readFileSync(result, "utf8"));
				if (reply.nonce !== nonce || reply.protocol !== 1 || !Number.isInteger(reply.assemblies) || reply.assemblies < 0 ||
					!Number.isInteger(reply.errors) || reply.errors < 0 || !["passed","failed"].includes(reply.status)) {
					throw new Error("Invalid or mismatched live Unity compile result.");
				}
				const diagnostics = Array.isArray(reply.diagnostics) ? reply.diagnostics.filter((s: unknown) => typeof s === "string").slice(0, 30).join("\n").slice(0, 6000) : "";
				if (reply.status !== "passed" || reply.errors !== 0 || reply.assemblies < 1) return { status: "failed", detail: "Live Unity compilation did not pass (" + reply.assemblies + " assemblies, " + reply.errors + " errors).\n" + diagnostics };
				return { status: "passed", detail: "Running Unity Editor compiled " + reply.assemblies + " assemblies with zero compiler errors; fresh request " + nonce + " completed. Compilation only, not Unity Test Runner." };
			}
			try {
				const stat = fs.statSync(heartbeat);
				if (stat.mtimeMs >= requestedAt && stat.size <= 32) {
					bridgeSeen = true;
					if (fs.readFileSync(heartbeat, "utf8") === "playing") return { status: "failed", detail: "Unity is in Play Mode. Exit Play Mode to compile; RimeForge will not stop your running game." };
				}
			} catch { /* Not loaded yet. */ }
			if (!bridgeSeen && !fs.existsSync(ack) && Date.now() >= bootstrapDeadline) break;
			if (Date.now() >= nextProbe) {
				const freshErrors = !fs.existsSync(ack) ? freshCompilerErrors(snapshot) : "";
				if (freshErrors) return { status: "failed", detail: "Unity reported fresh compiler errors before its verification bridge could start. Fix these errors and retry.\n" + freshErrors };
				if (await probe(root) === "closed") return { status: "closed", detail: "Editor exited during the compilation request." };
				nextProbe = Date.now() + 5000;
			}
			await delay(pollMs, undefined, { signal });
		}
		return { status: "failed", detail: (bridgeSeen || fs.existsSync(ack) ? "Live Unity compilation timed out without a completed result. " : installed ? "Editor bridge installed but did not respond. " : "Editor bridge did not respond. ") +
			"Exit Play Mode if active, focus Unity and use Assets > Refresh (Ctrl+R) once if Auto Refresh is off; fix any bootstrap compiler errors before retrying. No editor was closed or relaunched." };
	} catch (error) {
		signal?.throwIfAborted();
		return { status: "failed", detail: error instanceof Error ? error.message : String(error) };
	} finally {
		for (const file of [request, result, ack]) try { fs.rmSync(file, { force: true }); } catch { /* Best effort for cancelled requests. */ }
	}
}
