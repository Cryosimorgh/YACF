// Project-independent local memory; independent records prevent lost updates
// when different VS Code windows write concurrently.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createHash, randomUUID } from "node:crypto";
import type { MemoryRecord } from "./yacf-memory";

export type PermanentKind = "instruction" | "fact" | "lesson";
export type PermanentEntry = MemoryRecord & { category: PermanentKind };
export const permanentMemoryHome=()=>path.join(os.homedir(),".yacf");
const digest=(s:string)=>createHash("sha256").update(s).digest("hex");
const safeId=/^[a-f0-9]{64}$/;
function directory(p:string){
 fs.mkdirSync(p,{recursive:true,mode:0o700});
 const st=fs.lstatSync(p);
 if(!st.isDirectory()||st.isSymbolicLink())throw Error("Unsafe permanent memory directory");
}
function readFile(p:string):string{
 const st=fs.lstatSync(p);
 if(!st.isFile()||st.isSymbolicLink()||st.size>16*1024*1024)throw Error("Unsafe permanent memory file");
 return fs.readFileSync(p,"utf8");
}
function legacy(p:string,category:PermanentKind):PermanentEntry[]{
 try{return readFile(p).split(/\r?\n/).filter(Boolean).flatMap(line=>{
  try{const r=JSON.parse(line) as MemoryRecord;
   return safeId.test(r.id)&&typeof r.text==="string"&&typeof r.label==="string"?[{...r,category}]:[];
  }catch{return [];}
 });}
 catch(e){if((e as NodeJS.ErrnoException).code==="ENOENT")return [];throw e;}
}
export class PermanentMemory {
 readonly dir:string;
 constructor(readonly home=permanentMemoryHome()){
  directory(home);this.dir=path.join(home,"permanent-memory");directory(this.dir);
 }
 list():PermanentEntry[]{
  const rows=new Map<string,PermanentEntry>();
  for(const r of [...legacy(path.join(this.home,"standing-instructions.jsonl"),"instruction"),...legacy(path.join(this.home,"experience.jsonl"),"lesson")])rows.set(r.id,r);
  const names=fs.readdirSync(this.dir);
  for(const name of names){
   if(!/^[a-f0-9]{64}\.json$/.test(name))continue;
   try{
    const r=JSON.parse(readFile(path.join(this.dir,name))) as PermanentEntry;
    if(r.id===name.slice(0,-5)&&["instruction","fact","lesson"].includes(r.category)&&typeof r.text==="string"&&typeof r.label==="string")rows.set(r.id,r);
   }catch(e){if((e as NodeJS.ErrnoException).code!=="ENOENT")throw e;}
  }
  for(const name of names)if(/^[a-f0-9]{64}\.deleted$/.test(name))rows.delete(name.slice(0,-8));
  return [...new Map([...rows.values()].sort((a,b)=>a.at-b.at).map(r=>[JSON.stringify([r.category,r.text]),r])).values()].sort((a,b)=>b.at-a.at||a.id.localeCompare(b.id));
 }
 save(category:PermanentKind,text:string,label?:string,outcome?:MemoryRecord["outcome"],evidence?:string){
  text=text.trim();
  if(!text||text.length>2000)throw Error("Permanent memory must contain 1–2000 characters");
  if(!["instruction","fact","lesson"].includes(category))throw Error("Invalid memory category");
  const id=digest(JSON.stringify([category,text]));
  const existing=this.list().find(r=>r.category===category&&r.text===text);
  if(existing)return {id:existing.id,existing:true};
  const entry:PermanentEntry={id,category,kind:category==="lesson"?"approach":"note",text,label:category==="instruction"?"user standing instruction":category==="fact"?"user-authorized fact":(label?.slice(0,256)||"general lesson"),at:Date.now(),outcome,evidence:evidence?.slice(0,1000)};
  const dest=path.join(this.dir,id+".json");
  const tmp=dest+"."+randomUUID()+".tmp";
  try{
   fs.writeFileSync(tmp,JSON.stringify(entry),{flag:"wx",mode:0o600});
   fs.renameSync(tmp,dest);
   fs.rmSync(path.join(this.dir,id+".deleted"),{force:true});
  }finally{fs.rmSync(tmp,{force:true});}
  return {id,existing:false};
 }
 forget(id:string){
  if(!safeId.test(id))throw Error("Invalid memory ID");
  const entry=this.list().find(r=>r.id===id);
  if(!entry)return false;
  // Hide both the deterministic new ID and any equivalent legacy IDs.
  const all=[...legacy(path.join(this.home,"standing-instructions.jsonl"),"instruction"),...legacy(path.join(this.home,"experience.jsonl"),"lesson")];
  const ids=new Set([id,digest(JSON.stringify([entry.category,entry.text])),...all.filter(r=>r.category===entry.category&&r.text===entry.text).map(r=>r.id)]);
  for(const key of ids){
   const tombstone=path.join(this.dir,key+".deleted");
   try{fs.writeFileSync(tombstone,"",{flag:"wx",mode:0o600});}catch(e){if((e as NodeJS.ErrnoException).code!=="EEXIST")throw e;}
   fs.rmSync(path.join(this.dir,key+".json"),{force:true});
  }
  return true;
 }
}
