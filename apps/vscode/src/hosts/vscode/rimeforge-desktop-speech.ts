import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process"
import path from "node:path"
import * as vscode from "vscode"

export class DesktopSpeech {
	private child: ChildProcessWithoutNullStreams | undefined
	speak(input: string) {
		this.stop()
		// Pass text only through stdin: never interpolate model output into a shell command.
		const text = input
			.slice(0, 50_000)
			.replace(/```[\s\S]*?```/g, " code block ")
			.replace(/[#*`]/g, "")
			.trim()
		if (!text) return
		let exe: string
		let args: string[]
		if (process.platform === "win32") {
			exe = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
			const script =
				"[Console]::InputEncoding=[System.Text.Encoding]::UTF8; Add-Type -AssemblyName System.Speech; $s=New-Object System.Speech.Synthesis.SpeechSynthesizer; try { $s.Speak([Console]::In.ReadToEnd()) } finally { $s.Dispose() }"
			args = [
				"-NoLogo",
				"-NoProfile",
				"-NonInteractive",
				"-EncodedCommand",
				Buffer.from(script, "utf16le").toString("base64"),
			]
		} else if (process.platform === "darwin") {
			exe = "/usr/bin/say"
			args = ["-f", "-"]
		} else if (process.platform === "linux") {
			exe = "espeak-ng"
			args = ["--stdin"]
		} else throw new Error("Unsupported desktop")
		const child = spawn(exe, args, { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] })
		this.child = child
		child.stdout.resume()
		child.stderr.resume()
		child.stdin.on("error", () => {})
		child.once("error", () => {
			if (this.child === child) {
				this.child = undefined
				void vscode.window.showWarningMessage("RimeForge: local speech engine unavailable. On Linux install espeak-ng.")
			}
		})
		child.once("close", (code) => {
			if (this.child === child) {
				this.child = undefined
				if (code !== 0) void vscode.window.showWarningMessage("RimeForge: local speech playback failed.")
			}
		})
		child.stdin.end(text, "utf8")
	}
	stop() {
		const child = this.child
		this.child = undefined
		if (child && !child.killed) child.kill()
	}
}
