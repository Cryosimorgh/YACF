// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { type ReactNode, useEffect, useRef, useState } from "react"

export const toolbarIconClass = "flex h-5 w-5 shrink-0 items-center justify-center rounded border-0 bg-transparent p-0 cursor-pointer text-description hover:bg-[var(--vscode-toolbar-hoverBackground)] hover:text-foreground focus-visible:outline focus-visible:outline-1 disabled:opacity-40 disabled:cursor-default"

export default function ComposerIconMenu({ icon, label, active, children }: { icon: string; label: string; active?: boolean; children: ReactNode }) {
	const [open, setOpen] = useState(false)
	const [position, setPosition] = useState({ left: 0, bottom: 0 })
	const root = useRef<HTMLDivElement>(null)
	const trigger = useRef<HTMLButtonElement>(null)
	const reposition = () => {
		const rect = trigger.current?.getBoundingClientRect()
		if (!rect) return
		const width = Math.min(260, window.innerWidth - 16)
		setPosition({ left: Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8)), bottom: window.innerHeight - rect.top + 6 })
	}
	useEffect(() => {
		if (!open) return
		const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
		const escape = (event: KeyboardEvent) => {
			if (event.key === "Escape") { setOpen(false); trigger.current?.focus() }
		}
		document.addEventListener("pointerdown", outside)
		document.addEventListener("keydown", escape)
		window.addEventListener("resize", reposition)
		return () => {
			document.removeEventListener("pointerdown", outside)
			document.removeEventListener("keydown", escape)
			window.removeEventListener("resize", reposition)
		}
	}, [open])
	return (
		<div className="inline-flex shrink-0" ref={root}>
			<button aria-expanded={open} aria-label={label} className={toolbarIconClass + (active ? " !text-[var(--vscode-testing-iconPassed,#73c991)]" : "")} onClick={() => { reposition(); setOpen(!open) }} ref={trigger} title={label} type="button">
				<span aria-hidden="true" className={`codicon ${icon}`} />
			</button>
			{open && <div aria-label={label} className="fixed z-[1000] flex flex-col gap-2 rounded border border-[var(--vscode-widget-border,#666)] bg-[var(--vscode-editorWidget-background)] p-3 text-xs text-foreground shadow-lg overflow-y-auto" role="group" style={{ ...position, width: "min(260px, calc(100vw - 16px))", boxSizing: "border-box", maxHeight: "55vh" }}>{children}</div>}
		</div>
	)
}
