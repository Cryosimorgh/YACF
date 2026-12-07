// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { MemoryRecord } from "./yacf-memory";

// RimeForge symbol graph: deterministic lexical extraction, exact-token
// postings and bounded evidence. No provider calls or full source in the graph.
export const GRAPH_VERSION = 4;
export const INDEX_LABEL = "@project-index";
const FILE_LIMIT = 1024 * 1024;
const TOTAL_LIMIT = 256 * 1024 * 1024;
const MAX_FILES = 20000;
const MAX_SYMBOLS = 250000;
const MAX_FILE_SYMBOLS = 2048;
const SOURCE = /\.(?:tsx?|jsx?|mjs|cjs|mts|cts|py|pyi|go|rs|cs|fs|fsx|java|kt|kts|c|h|cc|cpp|hpp|cxx|hh|swift|rb|php|lua|zig|sh|ps1|bat|sql|proto|graphql|vue|svelte|html|css|scss|md|rst|toml|ya?ml|json|xml|cmake|gradle|gd|glsl|hlsl|wgsl|shader|uss|uxml)$/i;
const EXCLUDED = /(?:^|\/)(?:node_modules|vendor|third_party|third-party|\.git|\.yacf|\.rimeforge|dist|build|out|coverage|target|bin|obj|\.next|\.venv|venv|__pycache__|generated|\.cache|Library|Temp|packages-lock|test-results)(?:\/|$)|(?:^|\/)(?:\.env(?:\..*)?|\.npmrc|\.pypirc|credentials[^/]*|secrets?[^/]*|id_(?:rsa|ed25519)|[^/]*\.lock|[^/]*\.min\.[^/]+|[^/]*\.generated\.[^/]+|[^/]*\.g\.cs|package-lock\.json|composer\.lock)$/i;
const SENSITIVE = /-----BEGIN [^-]*PRIVATE KEY-----|(?:gh[pousr]_[A-Za-z0-9]{30,}|sk-[A-Za-z0-9_-]{24,}|AKIA[A-Z0-9]{16})|(?:api[_-]?key|password|secret|access[_-]?token)\s*[:=]\s*["'][^"'\r\n]{12,}["']/i;
const digest = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const normalize = (value: string) => value.replace(/\\/g, "/");
const lower = (value: string) => value.toLowerCase();
const STOP = new Set("the and for with how what where from this that does file files code function please need want make implement add fix change update project repo repository should would could there into have using use not but can then you our are new all only also must test tests in on of to as is it be at by or a an if do we me my your about some more now just".split(" "));
const CONTROL = new Set("if else for foreach while switch catch return throw new await lock using with match try finally sizeof typeof nameof default checked unchecked assert yield super base this".split(" "));
const compact = (value: string, n: number) => value.replace(/\s+/g, " ").trim().slice(0, n);

export interface SourceSnippet { start: number; end: number; text: string; symbol?: string }
export interface GraphSymbol {
	name: string; line: number; declaration: string; qualified?: string; id?: string;
	end?: number; kind?: "type" | "function" | "field"; refs?: string[]; outline?: string;
}
export interface IndexedFile {
	version: number; path: string; hash: string; lines: number;
	symbols: GraphSymbol[]; imports: string[]; edges: string[]; snippets: SourceSnippet[];
	stamp?: string; bytes?: number; refs?: string[];
}
export interface GraphCoverage {
	version: number; candidates: number; indexed: number; reused: number; skipped: number;
	truncated: boolean; reasons: Record<string, number>; revision?: string;
	trackedAndUnignoredFiles?: number; scope?: string; sourceReads?: number; sourceBytesRead?: number; symbols?: number; callRefs?: number;
}
export const isIndexedFile = (row: MemoryRecord) => row.source !== undefined;

function safeFile(root: string, relative: string) {
	const file = path.resolve(root, relative);
	const rel = path.relative(root, file);
	if (!rel || rel.startsWith(".." + path.sep) || rel === ".." || path.isAbsolute(rel)) return;
	try {
		const stat = fs.lstatSync(file);
		if (!stat.isFile() || stat.isSymbolicLink() || stat.size > FILE_LIMIT) return;
		const real = fs.realpathSync(file);
		const canonical = (p: string) => process.platform === "win32" ? lower(path.normalize(p)) : path.normalize(p);
		if (canonical(real) !== canonical(file)) return;
		const stamp = [stat.size, stat.mtimeMs, stat.ctimeMs, stat.ino, stat.dev].join(":");
		return { file, stamp, size: stat.size };
	} catch { return; }
}
function safeSource(root: string, relative: string) {
	const info = safeFile(root, relative);
	if (!info) return;
	try {
		const buffer = fs.readFileSync(info.file);
		const after = safeFile(root, relative);
		if (!after || after.stamp !== info.stamp || buffer.includes(0) || buffer.length > FILE_LIMIT) return;
		return { buffer, stamp: after.stamp };
	} catch { return; }
}
function eligible(file: string) {
	return !EXCLUDED.test(file) && (SOURCE.test(file) || /(?:^|\/)(?:Dockerfile|Makefile|CMakeLists\.txt|README|LICENSE)$/i.test(file));
}
function words(value: string): string[] {
	const identifiers = value.match(/[A-Za-z_$][\w$]*|\d+/g) ?? [];
	const out = new Set<string>();
	for (const id of identifiers) {
		for (const term of [id, ...id.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z])([A-Z][a-z])/g, "$1 $2").split(/[\s_$]+/)]) {
			const t = lower(term);
			if (t.length > 1 && !STOP.has(t) && !CONTROL.has(t)) out.add(t);
		}
	}
	return [...out];
}
export function graphQueryTerms(query: string) { return words(query.slice(0, 8000)).slice(0, 40); }

// Preserve line numbers; raw/interpolated strings and macros are best effort.
function mask(source: string, python: boolean) {
	const pattern = python
		? /#[^\r\n]*|"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'/g
		: /\/\/[^\r\n]*|\/\*[\s\S]*?\*\/|@"(?:[^"]|"")*"|"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|\x60(?:\\.|[^\x60\\])*\x60/g;
	return source.replace(pattern, value => value.replace(/[^\r\n]/g, " "));
}
function braceEnds(lines: readonly string[]) {
	const stack: number[] = [];
	const result = new Map<number, number>();
	for (let i = 0; i < lines.length; i++) {
		for (const c of lines[i]!) {
			if (c === "{") stack.push(i);
			if (c === "}" && stack.length) {
				const start = stack.pop()!;
				result.set(start, Math.max(result.get(start) ?? start, i));
			}
		}
	}
	return result;
}
const TYPE = /^\s*(?:(?:export|default|public|private|protected|internal|static|abstract|sealed|partial|readonly|unsafe|final|pub)\s+)*(?:class|struct|interface|trait|record(?:\s+struct)?|enum)\s+([A-Za-z_$][\w$]*)/;
const NAMED = /^\s*(?:(?:export|default|public|private|protected|internal|static|abstract|async|pub|unsafe|extern|inline)\s+)*(?:function|def|fn|func)\s+(?:\([^)]*\)\s*)?([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\s*\(/;
const METHOD = /^\s*(?:(?:public|private|protected|internal|static|async|virtual|override|readonly|final|inline|export|sealed|unsafe|new|abstract|extern|partial)\s+)*(?:(?:[\w$<>,.\[\]?*&]+\s+)+)?([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\s*\(/;
const FIELD = /^\s*(?:(?:public|private|protected|internal|static|readonly|const|volatile|sealed|new|export|let|var|final)\s+)+(?:[\w$<>,.\[\]?*&]+\s+)?([A-Za-z_$][\w$]*)\s*(?:[=:;{]|$)/;
function referenceNames(body: string): string[] {
	const out = new Set<string>();
	for (const m of body.matchAll(/\b([A-Za-z_$][\w$]*(?:\s*\.\s*[A-Za-z_$][\w$]*){0,2})\s*(?:<[^<>\r\n]{1,100}>)?\s*\(/g)) {
		const ref = m[1]!.replace(/\s+/g, "");
		const last = ref.split(".").at(-1)!;
		if (!CONTROL.has(last) && last.length > 1) out.add(ref);
		if (out.size >= 32) break;
	}
	return [...out];
}
function extract(file: string, source: string, hash: string, stamp: string, bytes: number): IndexedFile {
	const lines = source.split(/\r?\n/);
	const python = /\.pyi?$/i.test(file);
	const masked = mask(source, python).split(/\r?\n/);
	const braces = braceEnds(masked);
	const symbols: GraphSymbol[] = [];
	const imports = new Set<string>();
	const owners: { name: string; end: number }[] = [];
	const basename = path.posix.basename(file).replace(/\.[^.]+$/, "");
	const counts = new Map<string, number>();
	const importPatterns = [
		/\b(?:from\s+|require\s*\(\s*|import\s*\(\s*|import\s+)["']([^"']+)["']/g,
		/^\s*#\s*include\s*["<]([^">]+)[">]/g,
		/^\s*(?:from|import)\s+([.\w]+)(?:\s+import|\s|$)/g,
		/^\s*(?:using|use|package)\s+([\w.:]+)\s*;/g,
	];
	for (const line of lines) {
		for (const pattern of importPatterns) for (const m of line.matchAll(pattern)) if (m[1] && imports.size < 128) imports.add(m[1]);
	}
	const span = (start: number, headerEnd: number) => {
		if (python) {
			const indent = masked[start]!.match(/^\s*/)?.[0].length ?? 0;
			let end = headerEnd;
			for (let k = headerEnd + 1; k < masked.length; k++) {
				if (masked[k]!.trim() && (masked[k]!.match(/^\s*/)?.[0].length ?? 0) <= indent) break;
				end = k;
			}
			return end;
		}
		for (let k = start; k <= Math.min(masked.length - 1, headerEnd + 1); k++) {
			if (masked[k]!.includes("{")) return braces.get(k) ?? k;
			if (masked[k]!.includes("=>") || masked[k]!.includes(";")) return k;
		}
		return headerEnd;
	};
	for (let i = 0; i < lines.length && symbols.length < MAX_FILE_SYMBOLS; i++) {
		while (owners.length && owners[owners.length - 1]!.end < i) owners.pop();
		const line = masked[i]!;
		if (!line.trim()) continue;
		const type = TYPE.exec(line);
		let endHeader = i;
		let header = line.slice(0, 2048).replace(/<[^<>]*>/g, s => s.replace(/\s+/g, ""));
		if (!type && header.includes("(") && !/[;{}]|=>/.test(header) && !header.includes(")")) {
			for (let k = i + 1; k < Math.min(lines.length, i + 8); k++) {
				header = (header + " " + masked[k]!.trim()).slice(0, 2048);
				endHeader = k;
				if (masked[k]!.includes(")")) break;
			}
		}
		const method = NAMED.exec(header) ?? METHOD.exec(header);
		const validMethod = method && !CONTROL.has(method[1]!) && !/^\s*(?:return|await|throw|new)\b/.test(header) &&
			(!!NAMED.exec(header) || !!owners.length || /\b(?:public|private|protected|internal|static|export|async)\b/.test(header)) &&
			(/[{:]|=>/.test(header.slice(header.indexOf(")")+1)) || masked[endHeader+1]?.trim().startsWith("{") ||
				/\)\s*[^;{}]*;$/.test(header));
		const field = !type && !validMethod ? FIELD.exec(header) : null;
		const name = type?.[1] ?? (validMethod ? method?.[1] : field?.[1]);
		if (!name || CONTROL.has(name)) continue;
		const kind: GraphSymbol["kind"] = type ? "type" : validMethod ? "function" : "field";
		const owner = owners.map(s => s.name).join(".") || basename;
		const qualified = owner === name ? name : owner + "." + name;
		const end = kind === "field" ? i : span(i, endHeader);
		const declaration = compact(lines.slice(i, endHeader + 1).join(" "), 200);
		const key = qualified + ":" + declaration;
		const ordinal = counts.get(key) ?? 0;
		counts.set(key, ordinal + 1);
		const body = kind === "function" ? masked.slice(i, end + 1).join("\n") : header;
		const refs = referenceNames(body).filter(ref => ref.split(".").at(-1) !== name);
		const interesting = kind === "function" ? lines.slice(i + 1, end + 1).filter((value, k) =>
			!!masked[i + 1 + k]?.trim() && /\b(?:return|throw|if|else|switch|await|yield|foreach|for|while)\b|(?:\w\s*=)|\w\(/.test(value)) : [];
		const sample = interesting.length > 6 ? [...interesting.slice(0, 3), ...interesting.slice(-3)] : interesting;
		const outline = compact(sample.join(" | "), 260);
		symbols.push({ name, qualified, id: digest(file + ":" + key + ":" + ordinal).slice(0, 16), line: i + 1, end: end + 1,
			kind, declaration, refs, outline });
		if (kind === "type" && end > i) owners.push({ name, end });
		if (kind === "function" && end > i) i = end;
	}
	const refs = [...new Set(symbols.flatMap(s => s.refs ?? []))].slice(0, 512);
	return { version: GRAPH_VERSION, path: file, hash, stamp, bytes, lines: lines.length, symbols,
		imports: [...imports].sort(), edges: [], snippets: [], refs };
}
function resolveEdges(file: IndexedFile, available: Set<string>, aliases: Map<string, string[]>, owners: Map<string, Set<string>>) {
	const edges = new Set<string>();
	for (const item of file.imports) {
		const base = item.startsWith(".") ? path.posix.normalize(path.posix.join(path.posix.dirname(file.path), item)) : item;
		const stem = base.replace(/\.(?:mjs|cjs|js)$/, "");
		const candidates = [base, stem, ...[".ts",".tsx",".js",".jsx",".py",".go",".rs",".cs",".h",".hpp"].map(ext => stem+ext), ...["index.ts","index.tsx","index.js","__init__.py","mod.rs"].map(n=>base+"/"+n)];
		const exact = candidates.find(n => available.has(n));
		if (exact && exact !== file.path) { edges.add(exact); continue; }
		const matches = aliases.get(item.replace(/^@[^/]+\//,"").replace(/::|\./g,"/")) ?? aliases.get(item);
		if (matches?.length === 1 && matches[0] !== file.path) edges.add(matches[0]!);
	}
	for (const ref of file.refs ?? []) {
		if (!ref.includes(".")) continue;
		const files = owners.get(ref.split(".")[0]!);
		if (files?.size === 1) for (const target of files) if (target !== file.path) edges.add(target);
	}
	return [...edges].sort();
}
export function buildProjectIndex(root: string, previous: readonly MemoryRecord[]): { rows: MemoryRecord[]; coverage: GraphCoverage } {
	const all = [...new Set(execFileSync("git", ["-C",root,"ls-files","-z","--cached","--others","--exclude-standard"], {encoding:"utf8",timeout:30000,maxBuffer:16*1024*1024,windowsHide:true}).split("\0").filter(Boolean).map(normalize))].sort();
	const names = all.filter(eligible);
	const old = new Map(previous.flatMap(row => row.source ? [[row.source.path,row.source] as const] : []));
	const coverage: GraphCoverage = { version: GRAPH_VERSION, candidates:names.length,indexed:0,reused:0,skipped:0,truncated:false,reasons:{},
		trackedAndUnignoredFiles:all.length,scope:"Git tracked/unignored source; lexical symbols and candidate links",sourceReads:0,sourceBytesRead:0,symbols:0,callRefs:0 };
	try { coverage.revision = execFileSync("git",["-C",root,"rev-parse","HEAD"],{encoding:"utf8",timeout:5000,windowsHide:true,stdio:["ignore","pipe","ignore"]}).trim(); } catch { /* unborn branch */ }
	const skip = (reason:string,count=1) => { coverage.skipped+=count; coverage.reasons[reason]=(coverage.reasons[reason]??0)+count; };
	const files:IndexedFile[]=[];
	let bytes=0,symbolCount=0;
	for(let i=0;i<names.length;i++){
		if(i>=MAX_FILES||bytes>=TOTAL_LIMIT||symbolCount>=MAX_SYMBOLS){coverage.truncated=true;skip("index budget",names.length-i);break;}
		const name=names[i]!;
		const stat=safeFile(root,name);
		if(!stat){skip("unreadable, oversized or symlink");continue;}
		if(bytes+stat.size>TOTAL_LIMIT){coverage.truncated=true;skip("index byte budget");continue;}
		const cached=old.get(name);
		let file:IndexedFile;
		if(cached?.version===GRAPH_VERSION && cached.stamp===stat.stamp){
			file={...cached,edges:[]};coverage.reused++;
		}else{
			const live=safeSource(root,name);
			if(!live){skip("unreadable, binary or changed during indexing");continue;}
			coverage.sourceReads!++;coverage.sourceBytesRead!+=live.buffer.length;
			const text=live.buffer.toString("utf8");
			if(text.includes("\uFFFD")||SENSITIVE.test(text)){skip("encoding or possible secret");continue;}
			const hash=digest(live.buffer);
			if(cached?.version===GRAPH_VERSION&&cached.hash===hash){file={...cached,stamp:live.stamp,edges:[]};coverage.reused++;}
			else file=extract(name,text,hash,live.stamp,live.buffer.length);
		}
		if(symbolCount+file.symbols.length>MAX_SYMBOLS){coverage.truncated=true;skip("symbol budget");continue;}
		bytes+=stat.size;symbolCount+=file.symbols.length;files.push(file);
	}
	coverage.indexed=files.length;coverage.symbols=symbolCount;
	coverage.callRefs=files.reduce((sum,f)=>sum+f.symbols.reduce((n,s)=>n+(s.refs?.length??0),0),0);
	const available=new Set(files.map(f=>f.path));
	const aliases=new Map<string,string[]>();
	const owners=new Map<string,Set<string>>();
	for(const file of files){
		const parts=file.path.replace(/\.[^/.]+$/,"").split("/");
		for(let i=0;i<parts.length;i++){const key=parts.slice(i).join("/");const hits=aliases.get(key)??[];if(hits.length<2)hits.push(file.path);aliases.set(key,hits);}
		for(const sym of file.symbols.filter(s=>s.kind==="type")){const hits=owners.get(sym.name)??new Set<string>();hits.add(file.path);owners.set(sym.name,hits);}
	}
	const rows:MemoryRecord[]=files.map(file=>{
		file.edges=resolveEdges(file,available,aliases,owners);
		return {id:digest("file:"+file.path+":"+file.hash),kind:"graph",label:"file:"+file.path,text:"",at:0,source:file};
	});
	const metadata=JSON.stringify({...coverage,reused:undefined,sourceReads:undefined,sourceBytesRead:undefined});
	rows.unshift({id:digest(metadata),kind:"graph",label:INDEX_LABEL,text:metadata,at:0});
	return {rows,coverage};
}
interface SearchIndex {
	files: IndexedFile[];
	postings: Map<string,Map<number,number>>;
	summaries: Map<string,string>;
	byName: Map<string,{file:IndexedFile;symbol:GraphSymbol}[]>;
	callers: Map<string,{file:IndexedFile;symbol:GraphSymbol}[]>;
	reverse: Map<string,string[]>;
}
const searchCache=new WeakMap<readonly MemoryRecord[],SearchIndex>();
function indexFor(rows:readonly MemoryRecord[]):SearchIndex{
	const cached=searchCache.get(rows);if(cached)return cached;
	const files=rows.flatMap(r=>r.source?.version===GRAPH_VERSION?[r.source]:[]);
	const summaries=new Map(rows.filter(r=>!r.source&&r.label.startsWith("summary:")).map(r=>[r.label.slice(8),r.text]));
	const postings=new Map<string,Map<number,number>>(),byName:SearchIndex["byName"]=new Map(),callers:SearchIndex["callers"]=new Map(),reverse=new Map<string,string[]>();
	const append=(map:SearchIndex["byName"],key:string,entry:{file:IndexedFile;symbol:GraphSymbol})=>{const hits=map.get(key)??[];hits.push(entry);map.set(key,hits);};
	files.forEach((file,i)=>{
		const add=(value:string,weight:number)=>{for(const term of words(value)){const hits=postings.get(term)??new Map<number,number>();hits.set(i,Math.max(hits.get(i)??0,weight));postings.set(term,hits);}};
		add(file.path,12);add(summaries.get(file.path)??"",4);
		for(const symbol of file.symbols){
			add(symbol.qualified??symbol.name,16);add(symbol.declaration,7);add(symbol.outline??"",3);
			append(byName,lower(symbol.name),{file,symbol});
			if(symbol.qualified&&lower(symbol.qualified)!==lower(symbol.name))append(byName,lower(symbol.qualified),{file,symbol});
			if(symbol.id)append(byName,symbol.id,{file,symbol});
			for(const ref of symbol.refs??[]){add(ref,5);append(callers,lower(ref.split(".").at(-1)!),{file,symbol});}
		}
		for(const edge of file.edges){const hits=reverse.get(edge)??[];hits.push(file.path);reverse.set(edge,hits);}
	});
	const index={files,postings,summaries,byName,callers,reverse};searchCache.set(rows,index);return index;
}
function liveStatus(root:string|undefined,file:IndexedFile){
	if(!root)return true;
	const stat=safeFile(root,file.path);
	if(!stat)return true;
	if(stat.stamp===file.stamp)return false;
	const current=safeSource(root,file.path);
	return !current||digest(current.buffer)!==file.hash;
}
function symbolKey(symbol:GraphSymbol){return symbol.qualified??symbol.name;}
function normalizedQuery(query:string){return lower(query.trim().replace(/<[^<>]*>/g,"").replace(/::/g,"."));}
function symbolRank(symbol:GraphSymbol,query:string,terms:Set<string>){
	if(lower(symbolKey(symbol))===query||symbol.id===query)return 1000;
	if(lower(symbol.name)===query)return 900;
	return words(symbolKey(symbol)).reduce((n,t)=>n+(terms.has(t)?16:0),0)+words(symbol.declaration+" "+(symbol.outline??"")).reduce((n,t)=>n+(terms.has(t)?2:0),0);
}
export function locateInGraph(root:string|undefined,rows:readonly MemoryRecord[],query:string,limit=6){
	const ix=indexFor(rows);
	const normalized=normalizedQuery(query);
	const terms=new Set(graphQueryTerms(query));
	const scores=new Map<number,number>();
	for(const term of terms){
		const hits=ix.postings.get(term);if(!hits)continue;
		const idf=Math.log(1+ix.files.length/hits.size);
		for(const [i,w] of hits)scores.set(i,(scores.get(i)??0)+w*idf);
	}
	const exact=ix.byName.get(normalized)??[];
	const exactPaths=new Set(exact.map(e=>e.file.path));
	const ranked=ix.files.flatMap((file,i)=>{
		const score=(scores.get(i)??0)+(exactPaths.has(file.path)?1000:0)+(lower(file.path)===normalized.replace(/^file:/,"")?2000:0);
		return score>0?[{file,score}]:[];
	}).sort((a,b)=>b.score-a.score||a.file.path.localeCompare(b.file.path));
	const best=ranked[0]?.score??0;
	const matches=ranked.filter(r=>r.score>=best*0.18).slice(0,Math.min(8,Math.max(1,limit))).map(({file,score})=>{
		const stale=liveStatus(root,file);
		const symbols=file.symbols.map(symbol=>({symbol,rank:symbolRank(symbol,normalized,terms)}))
			.filter(s=>s.rank>0).sort((a,b)=>b.rank-a.rank||a.symbol.line-b.symbol.line).slice(0,6).map(s=>s.symbol);
		const references=stale?[]:symbols.flatMap(symbol=>(symbol.refs??[]).slice(0,8).map(ref=>{
			const qualified=ix.byName.get(lower(ref));
			const candidates=qualified?.length?qualified:ix.byName.get(lower(ref.split(".").at(-1)!))??[];
			return {from:symbolKey(symbol),ref,candidates:candidates.length===1?[candidates[0]!.file.path+":"+candidates[0]!.symbol.line]:[],ambiguous:candidates.length>1};
		})).slice(0,12);
		const callers=stale?[]:symbols.flatMap(symbol=>(ix.callers.get(lower(symbol.name))??[]).slice(0,5).map(e=>e.file.path+":"+e.symbol.line+" "+symbolKey(e.symbol))).filter((v,i,a)=>a.indexOf(v)===i).slice(0,8);
		return {path:file.path,score,stale,lines:file.lines,symbols:stale?symbols.map(s=>({...s,outline:undefined,refs:undefined})):symbols,
			dependencies:file.edges.slice(0,8),usedBy:(ix.reverse.get(file.path)??[]).slice(0,8),references,callers,
			snippets:[] as SourceSnippet[],notes:!stale&&ix.summaries.has(file.path)?[ix.summaries.get(file.path)!.slice(0,400)]:[]};
	});
	const ambiguity=exact.length>1?{count:exact.length,candidates:exact.slice(0,12).map(e=>({path:e.file.path,...e.symbol})),note:"Ambiguous symbol; use qualified name, path or ID."}:undefined;
	return {matches,ambiguity,totalMatches:ranked.length,indexedFiles:ix.files.length,note:ix.files.length?"Lexical candidate call links, not compiler-resolved dispatch. Verify live ranges before edits; stale nodes are navigation hints only.":"No current symbol index; graphize the project to upgrade."};
}
export function readGraphSource(root:string,rows:readonly MemoryRecord[],filePath:string,startLine:number,maxLines=80){
	const file=indexFor(rows).files.find(f=>f.path===normalize(filePath));
	if(!file)throw Error("Path is not indexed. Locate the symbol first.");
	const live=safeSource(root,file.path);
	if(!live)throw Error("Indexed source unavailable.");
	const text=live.buffer.toString("utf8");
	if(text.includes("\uFFFD")||SENSITIVE.test(text))throw Error("Source is not eligible for graph retrieval.");
	const lines=text.split(/\r?\n/),start=Math.max(1,Math.floor(startLine));
	if(!Number.isFinite(start)||start>lines.length)throw Error("Requested line is outside live source.");
	const selected:string[]=[];let chars=0;
	const count=Math.min(120,Math.max(1,Math.floor(maxLines)||80));
	for(let i=start-1;i<Math.min(lines.length,start-1+count);i++){
		const line=lines[i]!;if(chars+line.length+1>12000)break;
		selected.push(line);chars+=line.length+1;
	}
	if(!selected.length)throw Error("Requested line exceeds source budget.");
	const end=start+selected.length-1;
	return {path:file.path,start,end,totalLines:lines.length,next:end<lines.length?end+1:null,stale:digest(live.buffer)!==file.hash,text:selected.join("\n")};
}
export function buildGraphTaskContext(root:string|undefined,rows:readonly MemoryRecord[],query:string,maxChars=4800):string|undefined{
	const result=locateInGraph(root,rows,query,5);
	const entries:unknown[]=[];
	for(const hit of result.matches){
		const entry={path:hit.path,stale:hit.stale,symbols:hit.symbols.slice(0,4).map(s=>[symbolKey(s),s.line,s.end??s.line,s.kind,s.declaration,hit.stale?"":s.outline??"",hit.stale?[]:(s.refs??[]).slice(0,6)]),
			dependencies:hit.dependencies.slice(0,4),usedBy:hit.usedBy.slice(0,4),callers:hit.callers.slice(0,4),notes:hit.notes,snippets:[]};
		// Shrink the top match before dropping it on smaller model budgets.
		if(JSON.stringify([...entries,entry]).length<=maxChars) { entries.push(entry); continue; }
		const small={path:hit.path,stale:hit.stale,symbols:entry.symbols.slice(0,2).map(s=>s.slice(0,5)),dependencies:[],usedBy:[],callers:[],notes:[],snippets:[]};
		if(JSON.stringify([...entries,small]).length<=maxChars) entries.push(small);
	}
	return entries.length?JSON.stringify(entries):undefined;
}


/** Exact graph navigation; no guessing when overloaded or name-colliding. */
export function readGraphSymbols(root:string,rows:readonly MemoryRecord[],queries:readonly string[]){
	const ix=indexFor(rows);
	const result:unknown[]=[];
	let remaining=10000;
	for(const query of queries.slice(0,3)){
		const hits=ix.byName.get(normalizedQuery(query))??[];
		if(hits.length!==1){
			result.push({query,status:hits.length?"ambiguous":"not found",candidates:hits.slice(0,6).map(e=>[e.file.path,e.symbol.qualified,e.symbol.line,e.symbol.id])});
			continue;
		}
		const {file,symbol}=hits[0]!;
		if(liveStatus(root,file)){
			result.push({query,path:file.path,status:"stale; locate live declaration before reading"});
			continue;
		}
		const start=symbol.line,end=symbol.end??start;
		const chunk=readGraphSource(root,rows,file.path,start,Math.min(120,end-start+1));
		if(chunk.stale){result.push({query,path:file.path,status:"source changed during retrieval"});continue;}
		const item={query,path:file.path,start,end:chunk.end,symbolEnd:end,text:chunk.text};
		const size=JSON.stringify(item).length;
		if(size>remaining){
			result.push({query,path:file.path,start,symbolEnd:end,status:"source exceeds remaining batch budget; use read_source for a narrower range"});
			continue;
		}
		remaining-=size;result.push(item);
	}
	return {results:result,note:"Exact live source. A symbolEnd beyond end requires a targeted read of the remaining range."};
}

/** Model-facing locate response has one path per file and a hard size budget. */
export function compactGraphLookup(result:ReturnType<typeof locateInGraph>,maxChars=6000){
	const matches:unknown[]=[];
	for(const hit of result.matches){
		const symbols=hit.symbols.map(s=>[s.id,s.qualified??s.name,s.line,s.end??s.line,s.declaration,s.outline??"",s.refs??[]]);
		const entry={p:hit.path,stale:hit.stale,s:symbols.slice(0,4),d:hit.dependencies.slice(0,4),r:hit.callers.slice(0,4),
			c:hit.references.slice(0,6).map(x=>[x.from,x.ref,x.candidates,x.ambiguous])};
		if(JSON.stringify([...matches,entry]).length<=maxChars)matches.push(entry);
		else{
			const small={p:hit.path,stale:hit.stale,s:symbols.slice(0,2).map(s=>s.slice(0,5))};
			if(JSON.stringify([...matches,small]).length<=maxChars)matches.push(small);
		}
	}
	return {matches,legend:"p=path;s=[id,name,start,end,signature,outline,calls];d=dependency paths;r=candidate callers;c=[from,ref,candidate locations,ambiguous]",
		total:result.totalMatches,indexed:result.indexedFiles,
		ambiguity:result.ambiguity?{count:result.ambiguity.count,candidates:result.ambiguity.candidates.slice(0,6).map(s=>[s.path,s.qualified,s.line,s.id])}:undefined,
		note:result.note};
}
