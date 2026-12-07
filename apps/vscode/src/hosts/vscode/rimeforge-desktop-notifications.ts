// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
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
		"$ProgressPreference = 'SilentlyContinue'",
		"$stage = 'registration'",
		"try {",
		"$appId = 'Cryosimorgh.RimeForge'",
		"$key = 'HKCU:\\Software\\Classes\\AppUserModelId\\' + $appId",
		"if (-not (Test-Path $key)) { New-Item -Path $key -Force | Out-Null }",
		"New-ItemProperty -Path $key -Name DisplayName -Value 'RimeForge' -PropertyType String -Force | Out-Null",
		"New-ItemProperty -Path $key -Name ShowInSettings -Value 1 -PropertyType DWord -Force | Out-Null",
		"$stage = 'WinRT initialization'",
		"[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType=WindowsRuntime] | Out-Null",
		"[Windows.UI.Notifications.ToastNotifier, Windows.UI.Notifications, ContentType=WindowsRuntime] | Out-Null",
		"[Windows.UI.Notifications.NotificationSetting, Windows.UI.Notifications, ContentType=WindowsRuntime] | Out-Null",
		"[Windows.UI.Notifications.ToastNotification, Windows.UI.Notifications, ContentType=WindowsRuntime] | Out-Null",
		"[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType=WindowsRuntime] | Out-Null",
		"$xml = New-Object Windows.Data.Xml.Dom.XmlDocument",
		"$xml.LoadXml('<toast activationType=\"protocol\" launch=\"vscode:\"><visual><binding template=\"ToastGeneric\"><text>RimeForge</text><text>" + message + "</text></binding></visual></toast>')",
		"$stage = 'notifier creation'",
		"$notifier = [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($appId)",
		"if ($null -eq $notifier) { throw 'Windows did not return a toast notifier.' }",
		// Windows PowerShell may not project the optional WinRT property.
		// A null setting is not an indication that notifications are disabled.
		"$setting = $null",
		"try { $setting = $notifier.Setting } catch { $setting = $null }",
		"if ($null -ne $setting -and [string]$setting -ne 'Enabled' -and [string]$setting -ne '0') { throw ('Windows notifications unavailable: ' + $setting) }",
		"$stage = 'toast submission'",
		"$toast = [Windows.UI.Notifications.ToastNotification]::new($xml)",
		"$notifier.Show($toast)",
		"Write-Output 'RIMEFORGE_TOAST_SUBMITTED'",
		"} catch {",
		"Write-Output ('RIMEFORGE_TOAST_ERROR: ' + $stage + ': ' + ($_.Exception.Message -replace '[\\r\\n]+', ' '))",
		"exit 1",
		"}",
	].join("\n")
}

// execFile errors include the entire encoded script and PowerShell CLIXML.
// Never send those raw errors through the settings RPC.
export function notificationFailure(error: unknown): string {
	const details = error as { stdout?: unknown; code?: unknown; killed?: boolean } | null
	if (typeof details?.stdout === "string") {
		const line = details.stdout.split(/\r?\n/).find(value => value.startsWith("RIMEFORGE_TOAST_ERROR: "))
		if (line) return "Desktop notification failed: " + line.slice("RIMEFORGE_TOAST_ERROR: ".length, 240)
	}
	if (details?.killed) return "Desktop notification timed out."
	if (details?.code === "ENOENT") return "Desktop notification service executable was not found."
	return "Desktop notification failed. Check OS notification settings and the desktop notification service."
}

export async function notifyTaskCompletion(kind: NotificationKind): Promise<void> {
	const message = messages[kind]
	if (!message) throw new Error("Invalid notification type.")
	const options = { windowsHide: true, timeout: 15000, maxBuffer: 64 * 1024 }
	if (process.platform === "win32") {
		const powershell = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
		const encoded = Buffer.from(buildWindowsToastCommand(kind), "utf16le").toString("base64")
		try {
			const result = await run(powershell, ["-NoLogo", "-NoProfile", "-NonInteractive", "-STA", "-OutputFormat", "Text", "-EncodedCommand", encoded], options)
			if (!result.stdout.split(/\r?\n/).some(line => line.trim() === "RIMEFORGE_TOAST_SUBMITTED")) {
				throw new Error("Windows did not confirm toast submission.")
			}
		} catch (error) {
			throw new Error(notificationFailure(error))
		}
	} else if (process.platform === "darwin") {
		await run("/usr/bin/osascript", ["-e", "display notification " + JSON.stringify(message) + " with title \"RimeForge\""], options)
	} else if (process.platform === "linux") {
		await run("notify-send", ["--app-name=RimeForge", "RimeForge", message], options)
	} else {
		throw new Error("Native desktop notifications are unsupported on this platform.")
	}
}
