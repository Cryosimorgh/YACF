use anyhow::{Context, Result};
use crate::graph::Graph;
use rusqlite::{params, Connection};
use serde_json::Value;
use std::{fs, path::Path};

pub struct Store { db: Connection }
#[derive(Debug)]
pub struct Session { pub id: i64, pub title: String, pub workspace: String }
#[derive(Debug, Clone)]
pub struct Memory { pub id: i64, pub category: String, pub text: String }
impl Store {
    pub fn open(path: &Path) -> Result<Self> {
        if let Some(parent) = path.parent() { if !parent.as_os_str().is_empty() { fs::create_dir_all(parent)?; } }
        let db = Connection::open(path)?;
        db.execute_batch("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS sessions(id INTEGER PRIMARY KEY, title TEXT NOT NULL, workspace TEXT NOT NULL, history TEXT NOT NULL); CREATE TABLE IF NOT EXISTS permanent_memory(id INTEGER PRIMARY KEY, category TEXT NOT NULL, text TEXT NOT NULL, UNIQUE(category,text)); CREATE TABLE IF NOT EXISTS project_graphs(workspace TEXT PRIMARY KEY, graph TEXT NOT NULL);")?;
        Ok(Self { db })
    }
    pub fn create(&self, title: &str, workspace: &str) -> Result<i64> {
        self.db.execute("INSERT INTO sessions(title,workspace,history) VALUES(?1,?2,'[]')", params![title,workspace])?;
        Ok(self.db.last_insert_rowid())
    }
    pub fn save(&self, id: i64, history: &[Value]) -> Result<()> {
        let count = self.db.execute("UPDATE sessions SET history=?1 WHERE id=?2", params![serde_json::to_string(history)?,id])?;
        anyhow::ensure!(count == 1, "Session does not exist");
        Ok(())
    }
    pub fn load(&self, id: i64) -> Result<Vec<Value>> {
        let json: String = self.db.query_row("SELECT history FROM sessions WHERE id=?1", [id], |row| row.get(0))?;
        serde_json::from_str(&json).context("Invalid persisted session")
    }
    pub fn save_graph(&self,workspace:&str,graph:&Graph)->Result<()> {
        anyhow::ensure!(!workspace.is_empty(),"Workspace required");
        self.db.execute("INSERT INTO project_graphs(workspace,graph) VALUES(?1,?2) ON CONFLICT(workspace) DO UPDATE SET graph=excluded.graph",params![workspace,serde_json::to_string(graph)?])?;
        Ok(())
    }
    pub fn load_graph(&self,workspace:&str)->Result<Option<Graph>> {
        use rusqlite::OptionalExtension;
        let data:Option<String>=self.db.query_row("SELECT graph FROM project_graphs WHERE workspace=?1",[workspace],|r|r.get(0)).optional()?;
        data.map(|s|serde_json::from_str(&s).context("Invalid project graph")).transpose()
    }
    pub fn remember(&self, category: &str, text: &str) -> Result<()> {
        let text=text.trim();
        anyhow::ensure!(matches!(category,"instruction"|"fact"|"lesson"),"Invalid category");
        anyhow::ensure!(!text.is_empty() && text.chars().count()<=2000,"Memory must contain 1–2000 characters");
        self.db.execute("INSERT OR IGNORE INTO permanent_memory(category,text) VALUES(?1,?2)",params![category,text])?;
        Ok(())
    }
    pub fn forget(&self,id:i64)->Result<()> {
        self.db.execute("DELETE FROM permanent_memory WHERE id=?1",[id])?;
        Ok(())
    }
    pub fn memories(&self)->Result<Vec<Memory>> {
        let mut stmt=self.db.prepare("SELECT id,category,text FROM permanent_memory ORDER BY id DESC")?;
        let rows=stmt.query_map([],|r|Ok(Memory{id:r.get(0)?,category:r.get(1)?,text:r.get(2)?}))?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }
    pub fn list(&self) -> Result<Vec<Session>> {
        let mut stmt = self.db.prepare("SELECT id,title,workspace FROM sessions ORDER BY id DESC")?;
        let rows = stmt.query_map([], |r| Ok(Session{id:r.get(0)?,title:r.get(1)?,workspace:r.get(2)?}))?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn permanent_memory_is_global_deduplicated_and_deletable() {
        let dir=tempfile::tempdir().unwrap();
        let path=dir.path().join("memory.db");
        let store=Store::open(&path).unwrap();
        store.remember("instruction","Use Rust").unwrap();
        store.remember("instruction","Use Rust").unwrap();
        store.remember("lesson","Check errors").unwrap();
        assert!(store.remember("unknown","invalid").is_err());
        drop(store);
        let store=Store::open(&path).unwrap();
        let entries=store.memories().unwrap();
        assert_eq!(entries.len(),2);
        store.forget(entries[0].id).unwrap();
        assert_eq!(store.memories().unwrap().len(),1);
    }
    #[test]
    fn persists_and_separates_sessions() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("sessions.db");
        let store = Store::open(&path).unwrap();
        let a = store.create("A", "a").unwrap();
        let b = store.create("B", "b").unwrap();
        store.save(a, &[serde_json::json!({"role":"user","content":"hello"})]).unwrap();
        drop(store);
        let store = Store::open(&path).unwrap();
        assert_eq!(store.load(a).unwrap().len(), 1);
        assert!(store.load(b).unwrap().is_empty());
        assert_eq!(store.list().unwrap().len(), 2);
    }
}
