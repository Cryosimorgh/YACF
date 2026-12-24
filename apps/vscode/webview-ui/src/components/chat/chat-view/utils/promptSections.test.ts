import type { RimeforgeMessage } from "@shared/ExtensionMessage"
import { describe, expect, it } from "vitest"
import { groupActivity, isActivityGroup } from "./promptSections"

const say = (ts: number, type: NonNullable<RimeforgeMessage["say"]>, text = ""): RimeforgeMessage => ({
	ts,
	type: "say",
	say: type,
	text,
})

describe("reasoning activity stack", () => {
	it("groups intermediate progress and reasoning while leaving final answer visible", () => {
		const messages = [
			say(1, "reasoning"),
			say(2, "text", "Investigating"),
			say(3, "tool"),
			say(4, "reasoning"),
			say(5, "text", "Done"),
		]
		const result = groupActivity(messages)
		expect(result).toHaveLength(2)
		expect(isActivityGroup(result[0])).toBe(true)
		expect(Array.from(result[0] as RimeforgeMessage[])).toEqual(messages.slice(0, 4))
		expect(result[1]).toBe(messages[4])
	})
	it("never hides approvals or user follow-up messages", () => {
		const approval: RimeforgeMessage = { ts: 2, type: "ask", ask: "tool" }
		const result = groupActivity([
			say(1, "reasoning"),
			approval,
			say(3, "reasoning"),
			say(4, "user_feedback", "Next"),
			say(5, "reasoning"),
			say(6, "completion_result", "Done"),
		])
		expect(result).toHaveLength(6)
		expect(result[1]).toBe(approval)
		expect(result[3]).toMatchObject({ say: "user_feedback" })
		expect(result[5]).toMatchObject({ say: "completion_result" })
	})
})
