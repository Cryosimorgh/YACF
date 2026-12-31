// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { useEffect, useRef, useState } from "react"
import { UiServiceClient } from "@/services/grpc-client"
import ComposerIconMenu from "./ComposerIconMenu"
type Status = { enabled: boolean; saved: boolean; savedAt?: number; directory?: string; messages?: number; segments?: number }
export default function ChatMemoryMenu({ id }: { id: string }) {
 const [state,setState]=useState<Status>()
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState("")
 const [notice,setNotice]=useState("")
 const alive=useRef(true)
 async function run(action:string,enabled?:boolean){
  setBusy(true);setError("");setNotice("")
  try{
   const response=await UiServiceClient.manageYacfUpdates({value:"chat-memory:"+JSON.stringify({action,id,enabled})})
   if(!alive.current)return
   const next=JSON.parse(response.value) as Status
   setState(next)
   if(action==="digest")setNotice("Saved "+next.messages+" messages in "+next.segments+" digest segments.")
  }catch(e){if(alive.current)setError(e instanceof Error?e.message:"Chat memory unavailable")}
  finally{if(alive.current)setBusy(false)}
 }
 useEffect(()=>{alive.current=true;void run("status");return()=>{alive.current=false}},[id])
 return <ComposerIconMenu icon="codicon-book" label="Chat digest access" active={state?.enabled}>
  <div className="font-medium">Chat digest access</div>
  <label className="flex gap-2 items-start cursor-pointer"><input type="checkbox" checked={!!state?.enabled} disabled={busy||!state} onChange={e=>void run("toggle",e.target.checked)}/><span>Allow saved chat digests in this chat<span className="block text-description">Retrieve relevant saved chat digests on subsequent requests. Off by default. Permanent facts, instructions and lessons are available independently.</span></span></label>
  {id&&<><div className="border-t border-[var(--vscode-widget-border,transparent)] pt-2">
   <p className="m-0 mb-2 text-description">Digest the entire text history using the selected model. Saved locally for future opted-in chats. Review chat content for secrets first.</p>
   <button type="button" className="w-full rounded border-0 py-1.5 cursor-pointer bg-[var(--vscode-button-background)] text-[var(--vscode-button-foreground)] disabled:opacity-50" disabled={busy} onClick={()=>void run("digest")}>{busy?"Working…":state?.saved?"Refresh chat digest":"Digest current chat"}</button>
   {state?.savedAt&&<p className="text-description text-xs">Last saved: {new Date(state.savedAt).toLocaleString()}</p>}
  </div></>}
  {state?.directory&&state.saved&&<p className="text-description break-all m-0">{state.directory}</p>}
  {notice&&<p role="status" className="m-0">{notice}</p>}{error&&<p role="alert" className="m-0 text-[var(--vscode-errorForeground)]">{error}</p>}
 </ComposerIconMenu>
}
