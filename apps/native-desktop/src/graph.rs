//! Bounded lexical project index. Edges are candidates, not verified call graphs.
use crate::workspace::Workspace;
use anyhow::Result;
use ignore::WalkBuilder;
use regex::Regex;
use serde::{Deserialize,Serialize};
use std::{collections::BTreeSet,path::Path,sync::LazyLock};

const MAX_FILES:usize=4_000;
const MAX_BYTES:usize=32*1024*1024;
const MAX_SYMBOLS:usize=40_000;
const MAX_ENTRIES:usize=100_000;
static DECL:LazyLock<Regex>=LazyLock::new(||Regex::new(r"^\s*(?:(?:pub(?:\([^)]*\))?|export|public|private|protected|static|async|abstract|final|unsafe)\s+)*(?:fn|func|def|class|struct|enum|trait|interface|type|function|const)\s+([A-Za-z_][A-Za-z0-9_]*)").unwrap());
static SECRET:LazyLock<Regex>=LazyLock::new(||Regex::new(r#"(?i)-----BEGIN [^-]*PRIVATE KEY-----|(?:gh[pousr]_[A-Za-z0-9]{30,}|sk-[A-Za-z0-9_-]{24,}|AKIA[A-Z0-9]{16})|(?:api[_-]?key|password|secret|access[_-]?token)\s*[:=]\s*["'][^"']{12,}["']"#).unwrap());

#[derive(Clone,Debug,Serialize,Deserialize)]
pub struct Symbol { pub name:String,pub line:usize,pub declaration:String }
#[derive(Clone,Debug,Serialize,Deserialize)]
pub struct File { pub path:String,pub symbols:Vec<Symbol>,pub imports:Vec<String> }
#[derive(Clone,Debug,Serialize,Deserialize)]
pub struct Graph { pub version:u32,pub files:Vec<File>,pub skipped:usize,pub bytes:usize,pub truncated:bool }

fn excluded(name:&str)->bool {
    let n=name.to_ascii_lowercase();
    matches!(n.as_str(),".git"|".rimeforge"|".yacf"|".cline"|"node_modules"|"vendor"|"third_party"|"third-party"|"dist"|"build"|"target"|"bin"|"obj"|"coverage"|"generated"|"venv"|"__pycache__"|"id_rsa"|"id_ed25519"|"package-lock.json")
        || n.starts_with(".env") || n.starts_with("credentials") || n.starts_with("secret") || n.ends_with(".lock") || n.contains(".min.") || n.contains(".generated.")
}
fn source(path:&Path)->bool {
    let name=path.file_name().and_then(|x|x.to_str()).unwrap_or("");
    let ext=path.extension().and_then(|x|x.to_str()).unwrap_or("").to_ascii_lowercase();
    matches!(name,"Makefile"|"Dockerfile"|"CMakeLists.txt"|"README")
        || matches!(ext.as_str(),"rs"|"go"|"py"|"pyi"|"ts"|"tsx"|"js"|"jsx"|"cs"|"c"|"h"|"cpp"|"hpp"|"java"|"kt"|"swift"|"zig"|"lua"|"rb"|"php"|"sh"|"ps1"|"sql"|"proto"|"md"|"toml"|"yaml"|"yml")
}
fn short(line:&str)->String { line.trim().chars().take(240).collect() }
fn terms(q:&str)->BTreeSet<String> {
    q.split(|c:char|!c.is_ascii_alphanumeric()&&c!='_')
        .filter(|s|s.len()>1)
        .map(str::to_ascii_lowercase)
        .filter(|s|!matches!(s.as_str(),"the"|"and"|"for"|"with"|"where"|"from"|"this"|"that"|"file"|"files"|"code"|"function"|"please"|"need"|"want"|"make"|"implement"|"fix"|"add"|"change"|"update"|"project"|"repo"|"repository"|"should"|"would"|"could"|"using"|"use"|"not"|"test"))
        .take(40).collect()
}

impl Graph {
    pub fn build(workspace:&Workspace)->Result<Self> {
        let mut out=Self{version:1,files:Vec::new(),skipped:0,bytes:0,truncated:false};
        let mut symbols=0;
        let walker=WalkBuilder::new(workspace.root()).hidden(true).follow_links(false).require_git(false)
            .filter_entry(|e|e.depth()==0||!excluded(&e.file_name().to_string_lossy()))
            .build();
        for (visited,entry) in walker.enumerate() {
            if visited>=MAX_ENTRIES||out.files.len()>=MAX_FILES||symbols>=MAX_SYMBOLS||out.bytes>=MAX_BYTES {
                out.truncated=true;break;
            }
            let Ok(entry)=entry else {out.skipped+=1;continue;};
            if !entry.file_type().is_some_and(|t|t.is_file()) || !source(entry.path()) {continue;}
            let Ok(relative)=entry.path().strip_prefix(workspace.root()) else {out.skipped+=1;continue;};
            let Some(path)=relative.to_str() else {out.skipped+=1;continue;};
            let path=path.replace('\\',"/");
            let Ok(text)=workspace.read(&path) else {out.skipped+=1;continue;};
            if out.bytes+text.len()>MAX_BYTES {out.truncated=true;break;}
            out.bytes+=text.len();
            if text.contains('\0')||SECRET.is_match(&text) {out.skipped+=1;continue;}
            let mut file=File{path,symbols:Vec::new(),imports:Vec::new()};
            for (i,line) in text.lines().enumerate() {
                if let Some(c)=DECL.captures(line) {
                    if symbols<MAX_SYMBOLS && file.symbols.len()<512 {
                        file.symbols.push(Symbol{name:c[1].to_owned(),line:i+1,declaration:short(line)});
                        symbols+=1;
                    } else {out.truncated=true;}
                }
                let line=line.trim();
                if file.imports.len()<64 && ["use ","import ","from ","#include ","require(","using ","mod "].iter().any(|p|line.starts_with(*p)) {
                    file.imports.push(short(line));
                }
            }
            out.files.push(file);
        }
        out.files.sort_by(|a,b|a.path.cmp(&b.path));
        Ok(out)
    }
    pub fn locate(&self,query:&str,limit:usize)->String {
        let q=terms(query);
        if q.is_empty() {return "No meaningful query terms".into();}
        let score=|s:&str|->usize {terms(s).intersection(&q).count()};
        let mut matches=Vec::new();
        for file in &self.files {
            let path_score=score(&file.path);
            if path_score>0 {matches.push((path_score,format!("{} (path match)",file.path)));}
            for symbol in &file.symbols {
                let name_score=score(&symbol.name);
                let decl_score=score(&symbol.declaration);
                let n=name_score*8+decl_score*2+path_score;
                if n>0 {matches.push((n,format!("{}:{} — {}",file.path,symbol.line,symbol.declaration)));}
            }
            for import in &file.imports {
                let n=score(import);
                if n>0 {matches.push((n,format!("{} — dependency candidate: {}",file.path,import)));}
            }
        }
        matches.sort_by(|a,b|b.0.cmp(&a.0).then_with(||a.1.cmp(&b.1)));
        let lines=matches.into_iter().take(limit.clamp(1,12)).map(|(_,s)|s).collect::<Vec<_>>();
        if lines.is_empty() {return "No indexed matches; inspect current workspace".into();}
        format!("Cached lexical index; may be stale; candidate matches only. Verify with read_source before editing.\n{}",lines.join("\n"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn excludes_secrets_generated_files_and_finds_symbols() {
        let dir=tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("main.rs"),"use crate::storage;\npub fn restore_session() {}").unwrap();
        std::fs::write(dir.path().join("secret.rs"),"fn hidden_symbol() {}").unwrap();
        std::fs::write(dir.path().join("bad.rs"),"const api_key = \"sk-123456789012345678901234567890\";").unwrap();
        std::fs::create_dir(dir.path().join("target")).unwrap();
        std::fs::write(dir.path().join("target/generated.rs"),"fn generated() {}").unwrap();
        let graph=Graph::build(&Workspace::new(dir.path()).unwrap()).unwrap();
        assert_eq!(graph.files.len(),1);
        assert!(graph.locate("restore_session",6).contains("main.rs:2"));
        assert!(!graph.locate("hidden_symbol",6).contains("secret.rs"));
    }
}
