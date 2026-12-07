import { describe, expect, it } from "vitest"
import { buildWindowsToastCommand, notificationFailure, type NotificationKind } from "./rimeforge-desktop-notifications"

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
	it("reports concise notification failures without encoded commands or CLIXML", () => {
		expect(notificationFailure({ stdout: "RIMEFORGE_TOAST_ERROR: toast submission: Access denied\r\n", message: "EncodedCommand SECRET", stderr: "CLIXML" }))
			.toBe("Desktop notification failed: toast submission: Access denied")
		expect(notificationFailure({ message: "EncodedCommand SECRET", stderr: "CLIXML" })).not.toContain("SECRET")
		expect(notificationFailure({ killed: true })).toContain("timed out")
	})
	it("rejects arbitrary input instead of interpolating it into PowerShell", () => {
		expect(() => buildWindowsToastCommand("invalid" as NotificationKind)).toThrow("Invalid notification type.")
	})
})
