import { execFile } from "node:child_process"
import path from "node:path"
import { promisify } from "node:util"

const run = promisify(execFile)
export type NotificationKind = "task" | "response" | "test"
const messages: Record<NotificationKind, string> = {
	task: "Task completed.",
	response: "Response finished. Ready for your next instruction.",
	test: "Native desktop notifications are working.",
}

// Windows PowerShell 5.1 provides the OS WinRT toast API without npm packages,
// network access, an installed PowerShell module, administrator rights or a shell window.
// Only fixed application strings are interpolated, never task or user content.
export function buildWindowsToastCommand(kind: NotificationKind): string {
	const message = messages[kind]
	if (!message) throw new Error("Invalid notification type.")
	return [
		"$ErrorActionPreference = 'Stop'",
		"$appId = 'Cryosimorgh.RimeForge'",
		"$key = 'HKCU:\\Software\\Classes\\AppUserModelId\\' + $appId",
		"if (-not (Test-Path $key)) { New-Item -Path $key -Force | Out-Null }",
		"New-ItemProperty -Path $key -Name DisplayName -Value 'RimeForge' -PropertyType String -Force | Out-Null",
		"New-ItemProperty -Path $key -Name ShowInSettings -Value 1 -PropertyType DWord -Force | Out-Null",
		"[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType=WindowsRuntime] | Out-Null",
		"[Windows.UI.Notifications.ToastNotification, Windows.UI.Notifications, ContentType=WindowsRuntime] | Out-Null",
		"[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType=WindowsRuntime] | Out-Null",
		"$xml = New-Object Windows.Data.Xml.Dom.XmlDocument",
		"$xml.LoadXml('<toast activationType=\"protocol\" launch=\"vscode:\"><visual><binding template=\"ToastGeneric\"><text>RimeForge</text><text>" + message + "</text></binding></visual></toast>')",
		"$notifier = [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($appId)",
		"if ($notifier.Setting.ToString() -ne 'Enabled') { throw ('Windows notifications unavailable: ' + $notifier.Setting) }",
		"$toast = [Windows.UI.Notifications.ToastNotification]::new($xml)",
		"$notifier.Show($toast)",
	].join(";\n")
}

export async function notifyTaskCompletion(kind: NotificationKind): Promise<void> {
	const message = messages[kind]
	if (!message) throw new Error("Invalid notification type.")
	const options = { windowsHide: true, timeout: 15000, maxBuffer: 64 * 1024 }
	if (process.platform === "win32") {
		const powershell = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
		const encoded = Buffer.from(buildWindowsToastCommand(kind), "utf16le").toString("base64")
		await run(powershell, ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", encoded], options)
	} else if (process.platform === "darwin") {
		await run("/usr/bin/osascript", ["-e", "display notification " + JSON.stringify(message) + " with title \"RimeForge\""], options)
	} else if (process.platform === "linux") {
		await run("notify-send", ["--app-name=RimeForge", "RimeForge", message], options)
	} else {
		throw new Error("Native desktop notifications are unsupported on this platform.")
	}
}
