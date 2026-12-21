// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from "react"

export const toolbarIconClass = "flex h-6 w-6 shrink-0 items-center justify-center rounded border-0 bg-transparent p-0 cursor-pointer text-description hover:bg-[var(--vscode-toolbar-hoverBackground)] hover:text-foreground focus-visible:outline focus-visible:outline-1 disabled:opacity-40 disabled:cursor-default"
export const menuItemClass = "flex w-full items-center gap-2 rounded border-0 bg-transparent p-1.5 text-left text-foreground cursor-pointer hover:bg-[var(--vscode-toolbar-hoverBackground)] focus-visible:outline focus-visible:outline-1 disabled:opacity-50 disabled:cursor-default"
const MenuContext = createContext<boolean | null>(null)
export const useComposerMenuOpen = () => useContext(MenuContext)

type Props = { icon: string; label: string; displayLabel?: string; active?: boolean; children: ReactNode; keepMounted?: boolean; open?: boolean; onOpenChange?: (open: boolean) => void; closeWhen?: boolean }
export default function ComposerIconMenu({ icon, label, displayLabel, active, children, keepMounted, open: controlledOpen, onOpenChange, closeWhen }: Props) {
	const [localOpen, setLocalOpen] = useState(false)
	const open = controlledOpen ?? localOpen
	const setOpen = (value: boolean) => { setLocalOpen(value); onOpenChange?.(value) }
	const parentOpen = useComposerMenuOpen()
	const nested = parentOpen !== null
	const [position, setPosition] = useState({ left: 0, bottom: 0 })
	const root = useRef<HTMLDivElement>(null)
	const trigger = useRef<HTMLButtonElement>(null)
	const reposition = () => {
		const rect = trigger.current?.getBoundingClientRect()
		if (!rect || nested) return
		const width = Math.min(290, Math.max(0, window.innerWidth - 16))
		setPosition({ left: Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8)), bottom: window.innerHeight - rect.top + 6 })
	}
	useEffect(() => { if (closeWhen || parentOpen === false) setOpen(false) }, [closeWhen, parentOpen])
	useEffect(() => {
		if (!open || nested) return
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
	}, [open, nested])
	return (
		<div className={nested ? "flex flex-col w-full min-w-0" : "inline-flex shrink-0"} ref={root}>
			<button aria-expanded={open} aria-label={label} className={(nested ? menuItemClass : toolbarIconClass) + (active ? " !text-[var(--vscode-testing-iconPassed,#73c991)]" : "")} onClick={() => { reposition(); setOpen(!open) }} ref={trigger} title={label} type="button">
				<span aria-hidden="true" className={`codicon ${icon}`} />
				{nested && <><span className="flex-1 min-w-0">{displayLabel ?? label}</span><span aria-hidden="true" className={`codicon ${open ? "codicon-chevron-down" : "codicon-chevron-right"}`} /></>}
			</button>
			{(open || keepMounted) && <MenuContext.Provider value={open}>
				<div aria-label={label} hidden={!open} className={nested ? "flex flex-col gap-2 border-l border-[var(--vscode-widget-border,#666)] pl-2 ml-2 mt-1 mb-2 min-w-0" : "fixed z-[1000] flex flex-col gap-1 rounded border border-[var(--vscode-widget-border,#666)] bg-[var(--vscode-editorWidget-background)] p-2 text-xs text-foreground shadow-lg overflow-y-auto"} role="group" style={open ? (nested ? undefined : { ...position, width: "min(290px, calc(100vw - 16px))", boxSizing: "border-box", maxHeight: "min(65vh, 480px)" }) : {display:"none"}}>{children}</div>
			</MenuContext.Provider>}
		</div>
	)
}
