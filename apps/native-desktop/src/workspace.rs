use anyhow::{anyhow, bail, Context, Result};
use serde_json::{json, Value};
use std::{fs, io::{Read, Write}, path::{Component, Path, PathBuf}};

const MAX_FILE: usize = 128 * 1024;
const MAX_LIST: usize = 200;

#[derive(Clone)]
pub struct Workspace { root: PathBuf }
impl Workspace {
    pub fn new(root: impl AsRef<Path>) -> Result<Self> {
        let root = root.as_ref().canonicalize().context("Workspace directory does not exist")?;
        if !root.is_dir() { bail!("Workspace is not a directory"); }
        Ok(Self { root })
    }
    pub fn root(&self) -> &Path { &self.root }

    // Reject absolute paths, traversal, symlinks/reparse-point escapes, and
    // repository metadata. Only a final missing file may be created.
    fn resolve(&self, relative: &str, allow_missing: bool) -> Result<PathBuf> {
        if relative == "." || relative.is_empty() {
            return if allow_missing { Err(anyhow!("A file path is required")) } else { Ok(self.root.clone()) };
        }
        let mut path = self.root.clone();
        let parts: Vec<_> = Path::new(relative).components().collect();
        for (index, part) in parts.iter().enumerate() {
            let Component::Normal(name) = part else { bail!("Only workspace-relative paths are allowed"); };
            let name_str = name.to_string_lossy();
            if name_str.eq_ignore_ascii_case(".git") || name_str.contains(':') || name_str.ends_with([' ', '.']) {
                bail!("Restricted path component");
            }
            #[cfg(windows)]
            {
                let stem = name_str.split('.').next().unwrap_or("").to_ascii_uppercase();
                if matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$")
                    || ["COM", "LPT"].iter().any(|prefix| stem.strip_prefix(*prefix).is_some_and(|n| matches!(n, "1"|"2"|"3"|"4"|"5"|"6"|"7"|"8"|"9"|"¹"|"²"|"³"))) {
                    bail!("Windows device names are not supported");
                }
            }
            path.push(name);
            match fs::symlink_metadata(&path) {
                Ok(meta) => {
                    if meta.file_type().is_symlink() { bail!("Symlinks are not supported"); }
                    #[cfg(windows)]
                    {
                        use std::os::windows::fs::MetadataExt;
                        if meta.file_attributes() & 0x400 != 0 { bail!("Reparse points are not supported"); }
                    }
                    if !path.canonicalize()?.starts_with(&self.root) { bail!("Path escapes workspace"); }
                }
                Err(e) if e.kind() == std::io::ErrorKind::NotFound && allow_missing && index + 1 == parts.len() => {},
                Err(e) => return Err(e.into()),
            }
        }
        Ok(path)
    }

    pub fn read(&self, path: &str) -> Result<String> {
        let path = self.resolve(path, false)?;
        if !path.is_file() { bail!("Not a regular file"); }
        let mut bytes = Vec::new();
        fs::File::open(path)?.take((MAX_FILE + 1) as u64).read_to_end(&mut bytes)?;
        if bytes.len() > MAX_FILE { bail!("File is larger than 128 KiB"); }
        Ok(String::from_utf8(bytes).context("File is not UTF-8")?)
    }

    pub fn read_source(&self,path:&str,start:usize,count:usize)->Result<String> {
        anyhow::ensure!(start>0 && (1..=120).contains(&count),"Use positive start_line and 1–120 lines");
        let text=self.read(path)?;
        let mut result=String::new();
        for (i,line) in text.lines().enumerate().skip(start-1).take(count) {
            let next=format!("{}: {}\n",i+1,line);
            if result.len()+next.len()>16*1024 {result.push_str("[truncated at 16 KiB]");break;}
            result.push_str(&next);
        }
        if result.is_empty() {bail!("No source lines at requested range");}
        Ok(result)
    }
    pub fn list(&self, path: &str) -> Result<String> {
        let path = self.resolve(path, false)?;
        if !path.is_dir() { bail!("Not a directory"); }
        let mut entries = Vec::new();
        let mut truncated = false;
        for entry in fs::read_dir(path)? {
            let entry = entry?;
            let name = entry.file_name().to_string_lossy().into_owned();
            if name.eq_ignore_ascii_case(".git") { continue; }
            if entries.len() >= MAX_LIST { truncated = true; break; }
            let kind = entry.file_type()?;
            let suffix = if kind.is_symlink() { " [symlink]" } else if kind.is_dir() { "/" } else { "" };
            entries.push(format!("{name}{suffix}"));
        }
        entries.sort();
        if truncated { entries.push("[truncated at 200 entries]".into()); }
        Ok(entries.join("\n"))
    }

    pub fn preview_write(&self, path: &str, text: &str) -> Result<(String, Option<String>)> {
        if text.len() > MAX_FILE { bail!("Write exceeds 128 KiB"); }
        let target = self.resolve(path, true)?;
        if target.exists() && !target.is_file() { bail!("Target is not a regular file"); }
        if target.exists() && target.metadata()?.len() > MAX_FILE as u64 { bail!("Existing target exceeds size limit"); }
        let previous = if target.exists() { Some(self.read(path)?) } else { None };
        let description = format!("{}\n\n{}\n\nFull replacement content:\n{}", target.display(),
            if previous.is_some() { "Replace existing UTF-8 file" } else { "Create new file" }, text);
        Ok((description, previous))
    }

    pub fn write(&self, path: &str, text: &str, approved_previous: Option<&str>) -> Result<String> {
        let (_, current) = self.preview_write(path, text)?;
        if current.as_deref() != approved_previous { bail!("File changed since approval; request fresh approval"); }
        let target = self.resolve(path, true)?;
        let existed = target.exists();
        let parent = target.parent().ok_or_else(|| anyhow!("Missing parent directory"))?;
        let mut temp = tempfile::NamedTempFile::new_in(parent)?;
        temp.write_all(text.as_bytes())?;
        temp.as_file().sync_all()?;
        if existed {
            temp.as_file().set_permissions(fs::metadata(&target)?.permissions())?;
        }
        // Recheck after preparing the replacement. This is workspace scoping,
        // not an OS sandbox against a concurrently malicious local process.
        if self.resolve(path, true)? != target || target.exists() != existed { bail!("Target changed before write"); }
        if existed {
            if self.read(path)? != approved_previous.unwrap_or_default() { bail!("File changed before replacement"); }
            temp.persist(&target)?;
        } else { temp.persist_noclobber(&target)?; }
        Ok(format!("Wrote {} bytes to {}", text.len(), path))
    }
}

pub fn schemas(allow_writes: bool) -> Vec<Value> {
    let mut schemas = vec![
        json!({"type":"function","function":{"name":"list_directory","description":"List a workspace directory, using . for root","parameters":{"type":"object","properties":{"path":{"type":"string"}},"required":["path"],"additionalProperties":false}}}),
        json!({"type":"function","function":{"name":"read_file","description":"Read a UTF-8 workspace file, up to 128 KiB","parameters":{"type":"object","properties":{"path":{"type":"string"}},"required":["path"],"additionalProperties":false}}}),
    ];
    schemas.push(json!({"type":"function","function":{"name":"read_source","description":"Read a bounded numbered range of live UTF-8 source; up to 120 lines","parameters":{"type":"object","properties":{"path":{"type":"string"},"start_line":{"type":"integer","minimum":1},"max_lines":{"type":"integer","minimum":1,"maximum":120}},"required":["path","start_line","max_lines"],"additionalProperties":false}}}));
    if allow_writes {
        schemas.push(json!({"type":"function","function":{"name":"write_file","description":"Create or replace a file only after user approval; parent must exist","parameters":{"type":"object","properties":{"path":{"type":"string"},"content":{"type":"string"}},"required":["path","content"],"additionalProperties":false}}}));
    }
    schemas
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn scoped_tools() {
        let dir = tempfile::tempdir().unwrap();
        let w = Workspace::new(dir.path()).unwrap();
        w.write("hello.txt", "hello", None).unwrap();
        assert_eq!(w.read("hello.txt").unwrap(), "hello");
        w.write("hello.txt", "changed", Some("hello")).unwrap();
        assert_eq!(w.read("hello.txt").unwrap(), "changed");
        assert!(w.write("hello.txt", "stale", Some("hello")).is_err());
        assert_eq!(w.read("hello.txt").unwrap(), "changed");
        assert!(w.read("../secret").is_err());
        assert!(w.write(".git/config", "bad", None).is_err());
        assert!(w.write("missing/file", "bad", None).is_err());
        assert!(w.write("hello.txt", &"x".repeat(MAX_FILE+1), Some("changed")).is_err());
    }
    #[cfg(unix)]
    #[test]
    fn rejects_symlink() {
        let root = tempfile::tempdir().unwrap();
        let outside = tempfile::tempdir().unwrap();
        std::os::unix::fs::symlink(outside.path(), root.path().join("link")).unwrap();
        let w = Workspace::new(root.path()).unwrap();
        assert!(w.write("link/file", "bad", None).is_err());
    }
}
