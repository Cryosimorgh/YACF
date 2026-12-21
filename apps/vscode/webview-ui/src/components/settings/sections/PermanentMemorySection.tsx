import { useEffect, useState } from "react"
import { VSCodeButton, VSCodeTextArea, VSCodeTextField } from "@vscode/webview-ui-toolkit/react"
import { UiServiceClient } from "@/services/grpc-client"
import Section from "../Section"

type Kind="instruction"|"fact"|"lesson"
type RecordEntry={id:string;text:string;category:Kind;label:string;at:number;outcome?:string;evidence?:string}
type Page={directory:string;total:number;matched:number;offset:number;items:RecordEntry[]}
const labels:Record<Kind,string>={instruction:"Standing instruction",fact:"User fact",lesson:"Learned lesson"}

export default function PermanentMemorySection({renderSectionHeader}:{renderSectionHeader:(id:string)=>JSX.Element|null}){
 const [page,setPage]=useState<Page>()
 const [query,setQuery]=useState("")
 const [text,setText]=useState("")
 const [category,setCategory]=useState<"instruction"|"fact">("instruction")
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState("")
 async function run(action:string,extra:Record<string,unknown>={}){
  setBusy(true);setError("")
  try{
   const result=await UiServiceClient.manageYacfUpdates({value:"memory:"+JSON.stringify({action,query,offset:0,...extra})})
   setPage(JSON.parse(result.value) as Page)
   if(action==="add")setText("")
  }catch(e){setError(e instanceof Error?e.message:"Permanent memory unavailable")}
  finally{setBusy(false)}
 }
 useEffect(()=>{void run("list")},[])
 return <div>
  {renderSectionHeader("permanent-memory")}
  <Section>
   <p className="text-sm text-description">Stored on this PC, shared across projects, chats and model profiles. Standing instructions are supplied automatically. Facts, lessons and saved chat digests are available only when the composer’s cross-chat memory access is enabled. Learned lessons are evidence, not instructions.</p>
   {page&&<><div className="font-semibold">{page.total} saved records</div><p className="text-xs text-description break-all">{page.directory}</p></>}
   <h3 className="text-sm font-semibold">Add to permanent memory</h3>
   <select aria-label="Memory type" value={category} onChange={e=>setCategory(e.target.value==="fact"?"fact":"instruction")} disabled={busy} className="p-2 bg-[var(--vscode-input-background)] text-foreground border border-[var(--vscode-input-border,transparent)] rounded">
    <option value="instruction">Standing instruction</option><option value="fact">User fact / preference</option>
   </select>
   <VSCodeTextArea aria-label="Memory text" rows={4} value={text} placeholder="For example: Always run relevant tests before reporting completion." onInput={e=>setText((e.target as HTMLTextAreaElement).value)} disabled={busy} className="w-full"/>
   <VSCodeButton disabled={busy||!text.trim()||text.length>2000} onClick={()=>void run("add",{category,text})}>Save permanently</VSCodeButton>
   <p className="text-xs text-description">You can also say “Remember that…” or “From now on…” in any chat. Do not save passwords or API keys.</p>
   <h3 className="text-sm font-semibold">Saved memory</h3>
   <VSCodeTextField aria-label="Search memory" value={query} placeholder="Search memory" onInput={e=>setQuery((e.target as HTMLInputElement).value)} className="w-full"/>
   <VSCodeButton appearance="secondary" disabled={busy} onClick={()=>void run("list")}>Search / refresh</VSCodeButton>
   {error&&<p role="alert" className="text-[var(--vscode-errorForeground)]">{error}</p>}
   {page?.items.length===0&&<p className="text-description text-sm">No matching records.</p>}
   {page?.items.map(item=><div key={item.id} className="border border-[var(--vscode-widget-border,transparent)] rounded p-3 flex flex-col gap-2">
    <div className="flex items-center justify-between gap-2"><span className="text-xs text-description">{labels[item.category]}{item.outcome?" · "+item.outcome:""}</span><VSCodeButton appearance="secondary" disabled={busy} onClick={()=>void run("remove",{id:item.id,offset:page.offset})}>Remove</VSCodeButton></div>
    <div className="text-sm whitespace-pre-wrap break-words">{item.text}</div>
    {item.evidence&&<div className="text-xs text-description break-words">{item.evidence}</div>}
   </div>)}
   {page&&page.matched>25&&<div className="flex items-center justify-between"><VSCodeButton appearance="secondary" disabled={busy||page.offset===0} onClick={()=>void run("list",{offset:page.offset-25})}>Previous</VSCodeButton><span className="text-xs">{page.offset+1}–{page.offset+page.items.length} of {page.matched}</span><VSCodeButton appearance="secondary" disabled={busy||page.offset+25>=page.matched} onClick={()=>void run("list",{offset:page.offset+25})}>Next</VSCodeButton></div>}
   <p className="text-xs text-description">Removing a memory stops future retrieval. It does not remove copies in old transcripts or backups. Legacy memory files are preserved for compatibility.</p>
  </Section>
 </div>
}
