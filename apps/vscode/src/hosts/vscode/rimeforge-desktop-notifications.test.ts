// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { execFileSync } from "node:child_process"
import path from "node:path"
import { describe, expect, it } from "vitest"
import {
	buildNotificationChatUri,
	buildWindowsToastCommand,
	type NotificationKind,
	notificationFailure,
	notificationWorkspaceKey,
	parseNotificationTarget,
} from "./rimeforge-desktop-notifications"

describe("RimeForge native desktop notifications", () => {
	it.each([
		["task", "Task completed."],
		["response", "Response finished. Ready for your next instruction."],
		["test", "Native desktop notifications are working."],
	] as const)("builds a WinRT notification for %s", (kind, message) => {
		const command = buildWindowsToastCommand(kind)
		expect(command).toContain("Cryosimorgh.RimeForge")
		expect(command).toContain("CreateToastNotifier")
		expect(command).toContain("<text>RimeForge</text><text>" + message + "</text>")
		expect(command).toContain("$notifier.Show($toast)")
		expect(command).toContain("HKCU:")
		expect(command).not.toContain("Set-ExecutionPolicy")
		expect(command).not.toContain("showInformationMessage")
		expect(command).toContain("Windows.UI.Notifications.ToastNotifier,")
		expect(command).toContain("$null -ne $setting")
		expect(command).not.toContain(".Setting.ToString()")
		expect(command).toContain("RIMEFORGE_TOAST_SUBMITTED")
	})
	it("encodes the exact chat and workspace in the protocol activation XML", () => {
		const workspace = notificationWorkspaceKey(undefined, ["file:///repo"])
		const uri = buildNotificationChatUri("vscode-insiders", "Cryosimorgh.rimeforge", "task-123", workspace)
		expect(uri).toBe("vscode-insiders://Cryosimorgh.rimeforge/notification-chat?task=task-123&workspace=" + workspace)
		expect(parseNotificationTarget(new URL(uri).search + "&windowId=14")).toEqual({
			taskId: "task-123",
			workspaceKey: workspace,
		})
		const command = buildWindowsToastCommand("task", uri + "&windowId=14")
		expect(command).toContain('launch="' + uri.replace("&", "&amp;") + '&amp;windowId=14"')
	})
	it("rejects malformed targets and keeps distinct workspaces separate", () => {
		const key = notificationWorkspaceKey(undefined, ["file:///a", "file:///b"])
		expect(key).toBe(notificationWorkspaceKey(undefined, ["file:///b", "file:///a"]))
		expect(key).not.toBe(notificationWorkspaceKey(undefined, ["file:///a"]))
		expect(parseNotificationTarget("task=../secret&workspace=" + key)).toBeUndefined()
		expect(parseNotificationTarget("task=a&task=b&workspace=" + key)).toBeUndefined()
		expect(() => buildNotificationChatUri("vscode", "Cryosimorgh.rimeforge", "a'&b", key)).toThrow()
	})
	it("escapes XML and PowerShell metacharacters in activation attributes", () => {
		const command = buildWindowsToastCommand("task", "vscode://Cryosimorgh.rimeforge/notification-chat?x='&y=\"<")
		expect(command).toContain("x=&apos;&amp;y=&quot;&lt;")
	})
	it("reports concise notification failures without encoded commands or CLIXML", () => {
		expect(
			notificationFailure({
				stdout: "RIMEFORGE_TOAST_ERROR: toast submission: Access denied\r\n",
				message: "EncodedCommand SECRET",
				stderr: "CLIXML",
			}),
		).toBe("Desktop notification failed: toast submission: Access denied")
		expect(notificationFailure({ message: "EncodedCommand SECRET", stderr: "CLIXML" })).not.toContain("SECRET")
		expect(notificationFailure({ killed: true })).toContain("timed out")
	})
	it.skipIf(process.platform !== "win32")("parses the actual toast script with Windows PowerShell", () => {
		const source = Buffer.from(buildWindowsToastCommand("test"), "utf16le").toString("base64")
		const parser = [
			"$source = [Text.Encoding]::Unicode.GetString([Convert]::FromBase64String('" + source + "'))",
			"$tokens = $null",
			"$errors = $null",
			"[System.Management.Automation.Language.Parser]::ParseInput($source, [ref]$tokens, [ref]$errors) | Out-Null",
			"if ($errors.Count -gt 0) { $errors | ForEach-Object { Write-Output $_.Message }; exit 1 }",
			"Write-Output 'PARSE_OK'",
		].join("\n")
		const executable = path.join(
			process.env.SystemRoot || "C:\\Windows",
			"System32",
			"WindowsPowerShell",
			"v1.0",
			"powershell.exe",
		)
		const result = execFileSync(
			executable,
			["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(parser, "utf16le").toString("base64")],
			{
				encoding: "utf8",
				windowsHide: true,
				timeout: 15000,
			},
		)
		expect(result).toContain("PARSE_OK")
	})
	it("rejects arbitrary input instead of interpolating it into PowerShell", () => {
		expect(() => buildWindowsToastCommand("invalid" as NotificationKind)).toThrow("Invalid notification type.")
	})
})
