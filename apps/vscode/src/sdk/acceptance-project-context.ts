// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"

export type ProjectEvidence = { id: string; path: string; kind: "guidance" | "config" | "source" | "test"; lines: string; excerpt: string }
export type AcceptanceProjectContext = { project: string; inventory: "git" | "bounded local files" | "none"; files: ProjectEvidence[]; testCommands: { source: string; command: string; cwd: string }[] }
const MAX_FILES = 12
const MAX_CHARS = 12000
const MAX_FILE_BYTES = 256 * 1024
const excluded = /(?:^|\/)(?:\.git|\.yacf|\.vscode|node_modules|vendor|target|dist|build|out|coverage|\.venv|venv|__pycache__|bin|obj|\.cache|\.idea|secrets?|credentials?)(?:\/|$)/i
const sensitive = /(?:^|\/)(?:\.env(?:\..*)?|[^/]*(?:secret|credential|private[_-]?key)[^/]*|id_(?:rsa|ed25519)|[^/]+\.(?:pem|key|pfx|p12|jks|keystore|lock|lockb|sqlite|db)|package-lock\.json|pnpm-lock\.yaml|yarn\.lock)(?:$|\/)/i
const code = /\.(?:ts|tsx|js|jsx|mjs|cjs|py|go|rs|cs|java|kt|kts|swift|c|cc|cpp|h|hpp|vue|svelte|rb|php|sh|ps1|sql|toml|ya?ml|json|md|rst|txt|xml|gradle|proto)$/i
const manifest = /(?:^|\/)(?:package\.json|pyproject\.toml|requirements(?:-dev)?\.txt|go\.mod|Cargo\.toml|Makefile|CMakeLists\.txt|build\.gradle(?:\.kts)?|settings\.gradle(?:\.kts)?|pom\.xml|[^/]+\.csproj|[^/]+\.sln|pytest\.ini|vitest\.config\.[^/]+|jest\.config\.[^/]+|playwright\.config\.[^/]+|\.github\/workflows\/[^/]+\.ya?ml)$/i
const guidance = /(?:^|\/)(?:README(?:\.[^/]+)?|AGENTS\.md|CONTRIBUTING(?:\.[^/]+)?|TESTING(?:\.[^/]+)?|ARCHITECTURE(?:\.[^/]+)?)$/i
const testFile = /(?:^|\/)(?:tests?|__tests__|specs?)(?:\/|$)|(?:\.(?:test|spec)\.|(?:^|\/)test_[^/]+\.|_test\.go$|Test\.java$|Tests?\.cs$)/i
const stop = new Set("the this that with from should would could make add allow support feature implementation implement current project repository code tests test check using into for and not are has have when what how will".split(" "))
const tokens = (value: string) => [...new Set(value.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().match(/[a-z][a-z0-9_-]{2,}/g) ?? [])].filter(word => !stop.has(word)).slice(0, 45)
const git = (cwd: string, args: string[]) => execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", timeout: 3500, maxBuffer: 8 * 1024 * 1024, windowsHide: true, stdio: ["ignore", "pipe", "ignore"] })
const names = (value: string) => value.split("\0").filter(Boolean).map(name => name.replace(/\\/g, "/"))
function eligible(name: string) {
 return !name.startsWith("/") && !/(?:^|\/)\.\.(?:\/|$)/.test(name) && !excluded.test(name) && !sensitive.test(name) && (manifest.test(name) || guidance.test(name) || code.test(name)) &&
  !/(?:\.min\.|\.generated\.|\.snap$|\.map$|(?:^|\/)(?:fixtures?|snapshots?|datasets?)(?:\/|$))/i.test(name)
}
function walk(root: string) {
 const out: string[] = [], queue = [""]
 let visited = 0
 while (queue.length && visited++ < 350 && out.length < 16000) {
  const dir = queue.shift()!
  let entries: fs.Dirent[]
  try { entries = fs.readdirSync(path.join(root, dir), { withFileTypes: true }) } catch { continue }
  for (const entry of entries.sort((a,b)=>a.name.localeCompare(b.name))) {
   const name = dir ? dir + "/" + entry.name : entry.name
   if (excluded.test(name) || sensitive.test(name) || entry.isSymbolicLink()) continue
   if (entry.isDirectory() && (!entry.name.startsWith(".") || entry.name === ".github")) queue.push(name)
   else if (entry.isFile()) out.push(name)
   if (out.length >= 16000) break
  }
 }
 return out
}
function safeRead(root: string, relative: string): string | undefined {
 try {
  const target = path.resolve(root, relative)
  const stat = fs.lstatSync(target)
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_FILE_BYTES) return
  const actual = fs.realpathSync(target)
  const inside = path.relative(root,actual)
  if (inside.startsWith("..") || path.isAbsolute(inside)) return
  const text = fs.readFileSync(actual,"utf8")
  if (text.includes("\0") || /-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(text)) return
  return text
 } catch { return }
}
function redact(line: string) {
 // Do not include lines likely to contain literal credentials.
 if (/(?:api[_-]?key|access[_-]?token|client[_-]?secret|password|credential|private[_-]?key)\s*["']?\s*[:=]\s*["'][^"']{3,}/i.test(line)) return "[redacted credential-like assignment]"
 return line.replace(/\b(?:gh[pousr]_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{16,}|AKIA[A-Z0-9]{16})\b/g,"[redacted]")
}
function excerpt(text: string, terms: string[], kind: ProjectEvidence["kind"]) {
 const lines = text.split(/\r?\n/)
 const limit = kind === "guidance" || kind === "config" ? 38 : 24
 const scores = lines.map((line, index) => ({index, score: terms.reduce((sum, term) => sum + Number(line.toLowerCase().includes(term)),0)}))
 const best = scores.sort((a,b)=>b.score-a.score || a.index-b.index)[0]
 const start = kind === "guidance" || kind === "config" ? 0 : Math.max(0,(best?.score ? best.index : 0)-5)
 const selected = lines.slice(start,start+limit).map((line,index)=>`${start+index+1}: ${redact(line).slice(0,240)}`).join("\n").slice(0,1800)
 return { lines: `${start+1}-${Math.min(lines.length,start+limit)}`, excerpt: selected }
}
export function collectAcceptanceProjectContext(root: string | undefined, draft: string): AcceptanceProjectContext {
 if (!root) return {project:"No workspace open",inventory:"none",files:[],testCommands:[]}
 root = fs.realpathSync(root)
 let inventory: AcceptanceProjectContext["inventory"] = "git"
 let files: string[], changed = new Set<string>()
 try {
  files = names(git(root,["ls-files","-z","--cached","--others","--exclude-standard"]))
  try { changed = new Set(names(git(root,["diff","--name-only","-z","--relative","HEAD","--"]))) } catch { /* no initial commit */ }
 } catch { inventory = "bounded local files"; files = walk(root) }
 const terms = tokens(draft)
 const all = [...new Set(files)]
 const scored = all.filter(eligible).map(file=>{
  const kind: ProjectEvidence["kind"] = guidance.test(file) ? "guidance" : manifest.test(file) ? "config" : testFile.test(file) ? "test" : "source"
  const name = file.toLowerCase()
  const relevance = terms.reduce((sum,term)=>sum+(name.includes(term)?(term.length>=5?5:2):0),0)
  return {file,kind,score:relevance + Number(changed.has(file))*6 - file.split("/").length*0.3, relevant: relevance>0 || changed.has(file)}
 }).sort((a,b)=>b.score-a.score || a.file.localeCompare(b.file))
 const candidates = [
  ...scored.filter(f=>f.kind==="guidance").slice(0,2),
  ...scored.filter(f=>f.kind==="config").slice(0,4),
  ...scored.filter(f=>f.kind==="source" && f.relevant).slice(0,3),
  ...scored.filter(f=>f.kind==="test").slice(0,3),
  ...scored.filter(f=>f.kind==="source" && !f.relevant).slice(0,2),
 ]
 const evidence:ProjectEvidence[]=[], testCommands:AcceptanceProjectContext["testCommands"]=[]
 let used=0
 for(const c of candidates) {
  if(evidence.length>=MAX_FILES || MAX_CHARS-used<180) break
  const raw=safeRead(root,c.file)
  if(!raw?.trim())continue
  const id="P"+String(evidence.length+1).padStart(2,"0")
  let snippet=excerpt(raw,terms,c.kind)
  if(c.file.endsWith("package.json")) {
   try {
    const config=JSON.parse(raw) as {name?:string;packageManager?:string;scripts?:Record<string,unknown>}
    const scripts=Object.entries(config.scripts??{}).filter(([name,body])=>/^(?:test|check|verify|lint|build|e2e)(?::|$)/i.test(name)&&typeof body==="string").slice(0,14)
    const cwd=path.posix.dirname(c.file), prefix=cwd==="."?"":cwd+"/"
    const manager=config.packageManager?.split("@")[0]??(all.some(f=>f===prefix+"bun.lock"||f===prefix+"bun.lockb")?"bun":all.some(f=>f===prefix+"pnpm-lock.yaml")?"pnpm":all.some(f=>f===prefix+"yarn.lock")?"yarn":"npm")
    const supported=["npm","bun","pnpm","yarn"].includes(manager)?manager:"npm"
    snippet={lines:"package metadata",excerpt:JSON.stringify({name:config.name, packageManager:supported, scripts:Object.fromEntries(scripts.map(([name,body])=>[name,redact(String(body)).slice(0,180)]))}).slice(0,1800)}
    for(const [name,body] of scripts) if(/^(?:test|e2e)(?::|$)/i.test(name)&&/^[\w:-]+$/.test(name)&&!redact(String(body)).includes("[redacted"))testCommands.push({source:id,command:supported+" run "+name,cwd})
   } catch { /* retain bounded source snippet */ }
  }
  const available=MAX_CHARS-used
  if(available<180) break
  snippet.excerpt=snippet.excerpt.slice(0,available)
  evidence.push({id,path:c.file,kind:c.kind,...snippet})
  used+=snippet.excerpt.length
  const cwd=path.posix.dirname(c.file)
  if(/(?:^|\/)go\.mod$/.test(c.file))testCommands.push({source:id,command:"go test ./...",cwd})
  if(/(?:^|\/)Cargo\.toml$/.test(c.file))testCommands.push({source:id,command:"cargo test",cwd})
  if(/(?:^|\/)pom\.xml$/.test(c.file))testCommands.push({source:id,command:"mvn test",cwd})
 }
 return {project:path.basename(root),inventory,files:evidence,testCommands:testCommands.slice(0,16)}
}
