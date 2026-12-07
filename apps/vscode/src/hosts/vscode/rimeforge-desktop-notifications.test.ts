import { describe, expect, it } from "vitest"
import { buildWindowsToastCommand, type NotificationKind } from "./rimeforge-desktop-notifications"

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
	})
	it("rejects arbitrary input instead of interpolating it into PowerShell", () => {
		expect(() => buildWindowsToastCommand("invalid" as NotificationKind)).toThrow("Invalid notification type.")
	})
})
