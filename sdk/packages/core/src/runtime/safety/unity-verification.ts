// Unity verification uses the existing approved run_commands tool, but waits
// directly for the editor and inspects its private, fresh log before truncation.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

export const UNITY_VERIFY_COMMAND = "rimeforge verify-unity";
export const UNITY_VERIFY_TIMEOUT_MS = 15 * 60_000;
const maxLogBytes = 64 * 1024 * 1024;

export function isUnityVerificationCommand(command: string | { command: string; args?: string[] }): boolean {
	return typeof command === "string" && command.trim() === UNITY_VERIFY_COMMAND;
}

const compilerFailure = /\berror\s+CS\d+\b|scripts have compiler errors|compilation failed|compiler errors were found|failed to resolve project|another Unity instance|project is already open|batchmode quit with failure|(?:fatal error|license activation failed)/i;
const completed = /Exiting batchmode successfully|Batchmode quit successfully|\*\*\* Tundra build success|script compilation (?:succeeded|finished)|compilation finished/i;

export function inspectUnityLog(log: string, exitCode: number | null): string | undefined {
	if (exitCode !== 0) return "Unity exited with code " + String(exitCode);
	if (compilerFailure.test(log)) return "Unity reported compiler, project or licensing errors";
	if (!completed.test(log)) return "Unity log did not contain a successful compilation or batch completion";
	return undefined;
}

function editorPath(version: string, env: NodeJS.ProcessEnv): string | undefined {
	const home = os.homedir();
	const candidates = [
		env.UNITY_EDITOR_PATH,
		...([env.ProgramFiles, env["ProgramFiles(x86)"]].filter(Boolean).map(dir => path.join(dir!, "Unity", "Hub", "Editor", version, "Editor", "Unity.exe"))),
		path.join("/Applications/Unity/Hub/Editor", version, "Unity.app/Contents/MacOS/Unity"),
		path.join(home, "Unity/Hub/Editor", version, "Editor/Unity"),
		path.join("/opt/unity/Editor/Unity"),
		...(env.PATH ?? "").split(path.delimiter).filter(Boolean).map(dir => path.join(dir, process.platform === "win32" ? "Unity.exe" : "Unity")),
	];
	return candidates.find(candidate => {
		try { return !!candidate && fs.statSync(candidate).isFile(); } catch { return false; }
	});
}

export async function verifyUnityProject(root: string, signal?: AbortSignal, env = process.env): Promise<string> {
	const failure = (reason: string, excerpt = "") => "[RimeForge Unity verification FAILED] " + reason + (excerpt ? "\n" + excerpt : "");
	signal?.throwIfAborted();
	let version: string;
	try {
		const projectVersion = fs.readFileSync(path.join(root, "ProjectSettings", "ProjectVersion.txt"), "utf8");
		const match = /^m_EditorVersion:\s*([\w.-]+)\s*$/m.exec(projectVersion);
		if (!match) return failure("Cannot determine the Unity project editor version.");
		version = match[1]!;
	} catch { return failure("ProjectSettings/ProjectVersion.txt not found at the workspace root."); }
	// Never close the user's editor or delete its lock file. Unity cannot
	// safely open the same project twice; a clean batch compile needs ownership.
	if (fs.existsSync(path.join(root, "Temp", "UnityLockfile"))) {
		return failure("Unity project is locked by an open editor (or an existing lock). Close the editor safely and rerun; RimeForge will not remove the lock or claim a compile.");
	}
	const executable = editorPath(version, env);
	if (!executable) return failure("Unity " + version + " not found. Install the project's editor version or set UNITY_EDITOR_PATH to its executable.");
	const directory = fs.mkdtempSync(path.join(os.tmpdir(), "rimeforge-unity-"));
	const logPath = path.join(directory, "compile.log");
	try {
		const exit = await new Promise<number | null>((resolve, reject) => {
			const child = spawn(executable, ["-batchmode", "-nographics", "-projectPath", path.resolve(root), "-logFile", logPath, "-quit"], {
				cwd: root, env, signal, windowsHide: true, stdio: "ignore",
				timeout: UNITY_VERIFY_TIMEOUT_MS - 5000,
			});
			child.once("error", reject);
			child.once("close", resolve);
		});
		signal?.throwIfAborted();
		const stat = fs.statSync(logPath);
		if (!stat.isFile() || stat.size > maxLogBytes) return failure("Unity log missing or exceeds the safe inspection limit.");
		const log = fs.readFileSync(logPath, "utf8");
		const reason = inspectUnityLog(log, exit);
		if (reason) {
			const errors = log.split(/\r?\n/).filter(line => compilerFailure.test(line)).slice(0, 30).join("\n");
			return failure(reason, (errors || log.slice(-3000)).slice(0, 6000));
		}
		return "[RimeForge Unity verification PASSED] Unity " + version + " exited with code 0; fresh complete editor log inspected; no compiler errors. Compilation only, not Unity Test Runner.";
	} catch (error) {
		signal?.throwIfAborted();
		return failure(error instanceof Error ? error.message : String(error));
	} finally {
		try { fs.rmSync(directory, { recursive: true, force: true }); } catch { /* The editor may still hold the log on cancellation. */ }
	}
}
