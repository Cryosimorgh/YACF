// Local, opt-in cross-chat memory. No raw chat transcript is stored here.
import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { permanentMemoryHome } from "./yacf-permanent-memory";
import type { MemoryRecord } from "./yacf-memory";
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const read = (p: string): string | undefined => {
 try { const st = fs.lstatSync(p); if (!st.isFile() || st.isSymbolicLink() || st.size > 32 * 1024 * 1024) throw Error("Unsafe chat memory file"); return fs.readFileSync(p, "utf8"); }
 catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return undefined; throw e; }
};
function dir(p: string) { fs.mkdirSync(p, { recursive: true, mode: 0o700 }); const st = fs.lstatSync(p); if (!st.isDirectory() || st.isSymbolicLink()) throw Error("Unsafe chat memory directory"); }
function write(p: string, value: string) { const tmp = p + "." + randomUUID() + ".tmp"; try { fs.writeFileSync(tmp, value, { flag: "wx", mode: 0o600 }); fs.renameSync(tmp,p); } finally { fs.rmSync(tmp,{force:true}); } }
export interface ChatDigest { session: string; title: string; at: number; chunks: string[]; messages: number; }
export class ChatDigestStore {
 readonly directory: string;
 private readonly settings: string;
 constructor(home = permanentMemoryHome()) { dir(home); this.directory = path.join(home,"chat-digests"); dir(this.directory); this.settings = path.join(home,"chat-memory-access"); dir(this.settings); }
 enabled(session: string): boolean { return read(path.join(this.settings,hash(session)+".json")) === "true"; }
 setEnabled(session: string, enabled: boolean) { if (!session) throw Error("Missing chat ID"); write(path.join(this.settings,hash(session)+".json"),String(enabled)); }
 get(session: string): ChatDigest | undefined { const raw = read(path.join(this.directory,hash(session)+".json")); return raw ? JSON.parse(raw) as ChatDigest : undefined; }
 save(session: string,title: string,chunks: string[],messages: number) {
  if (!session || !chunks.length || chunks.some(c => !c.trim() || c.length > 12000)) throw Error("Invalid digest");
  const entry: ChatDigest = { session,title:title.slice(0,200),at:Date.now(),chunks,messages };
  const json = JSON.stringify(entry); if (Buffer.byteLength(json) > 32*1024*1024) throw Error("Digest exceeds storage budget");
  write(path.join(this.directory,hash(session)+".json"),json);
  return entry;
 }
 records(excludeSession: string): MemoryRecord[] {
  return fs.readdirSync(this.directory).filter(n=>/^[a-f0-9]{64}\.json$/.test(n)).flatMap(n=>{
   const raw=read(path.join(this.directory,n)); if (!raw) return [];
   const item=JSON.parse(raw) as ChatDigest;
   if (item.session===excludeSession || !Array.isArray(item.chunks) || hash(item.session)+".json"!==n) return [];
   return item.chunks.map((text,i)=>({id:hash("chat-digest:"+item.session+":"+i),kind:"note" as const,title:item.title,label:"Chat digest: "+item.title+" ["+item.session+" / "+(i+1)+"/"+item.chunks.length+"]",text,at:item.at}));
  });
 }
}
