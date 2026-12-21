// Preserve only focus that belonged to the composer before the host lost focus.
import { useEffect, useRef, type RefObject } from "react"
export function useComposerFocusRetention(field: RefObject<HTMLTextAreaElement | null>) {
 const wasFocused=useRef(false)
 const selection=useRef<{start:number;end:number;direction:"forward"|"backward"|"none";scroll:number}|null>(null)
 useEffect(()=>{
  let frame=0
  const capture=()=>{
   const el=field.current
   if(el && (document.activeElement===el||wasFocused.current)){
    wasFocused.current=true
    selection.current={start:el.selectionStart,end:el.selectionEnd,direction:el.selectionDirection,scroll:el.scrollTop}
   }
  }
  const focusin=(e:FocusEvent)=>{
   if(e.target===field.current){wasFocused.current=true;return}
   if(e.target!==document.body&&e.target!==document.documentElement)wasFocused.current=false
  }
  const pointer=(e:PointerEvent)=>{if(e.target!==field.current)wasFocused.current=false}
  const restore=()=>{
   if(document.visibilityState==="hidden"||!wasFocused.current)return
   cancelAnimationFrame(frame)
   frame=requestAnimationFrame(()=>{
    const el=field.current, active=document.activeElement
    if(!el||!el.isConnected||el.disabled||!wasFocused.current|| (active!==el&&active!==document.body&&active!==document.documentElement&&active!==null))return
    if(active!==el)el.focus({preventScroll:true})
    if(selection.current){const {start,end,direction,scroll}=selection.current;el.setSelectionRange(start,end,direction);el.scrollTop=scroll;selection.current=null}
   })
  }
  const visibility=()=>{if(document.visibilityState==="hidden")capture();else restore()}
  wasFocused.current=document.activeElement===field.current
  document.addEventListener("focusin",focusin)
  document.addEventListener("pointerdown",pointer,true)
  document.addEventListener("visibilitychange",visibility)
  window.addEventListener("blur",capture)
  window.addEventListener("focus",restore)
  return()=>{cancelAnimationFrame(frame);document.removeEventListener("focusin",focusin);document.removeEventListener("pointerdown",pointer,true);document.removeEventListener("visibilitychange",visibility);window.removeEventListener("blur",capture);window.removeEventListener("focus",restore)}
 },[field])
}
