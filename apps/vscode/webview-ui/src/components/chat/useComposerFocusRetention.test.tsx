import { act, render, screen, fireEvent, waitFor } from "@testing-library/react"
import { useRef } from "react"
import { describe, expect, it } from "vitest"
import { useComposerFocusRetention } from "./useComposerFocusRetention"
function Fixture() {
 const ref=useRef<HTMLTextAreaElement>(null)
 useComposerFocusRetention(ref)
 return <><textarea aria-label="draft" defaultValue="abcdef" ref={ref}/><button type="button">Other</button></>
}
describe("composer focus retention",()=>{
 it("restores composer and selection after host focus returns",async()=>{
  render(<Fixture/>)
  const input=screen.getByLabelText("draft") as HTMLTextAreaElement
  act(()=>{input.focus();input.setSelectionRange(2,4);window.dispatchEvent(new Event("blur"));input.blur();window.dispatchEvent(new Event("focus"))})
  await waitFor(()=>expect(document.activeElement).toBe(input))
  expect(input.selectionStart).toBe(2);expect(input.selectionEnd).toBe(4)
 })
 it("does not steal focus from another control",async()=>{
  render(<Fixture/>)
  const input=screen.getByLabelText("draft")
  const other=screen.getByText("Other")
  act(()=>{input.focus();window.dispatchEvent(new Event("blur"));fireEvent.pointerDown(other);other.focus();window.dispatchEvent(new Event("focus"))})
  await waitFor(()=>expect(document.activeElement).toBe(other))
 })
})
