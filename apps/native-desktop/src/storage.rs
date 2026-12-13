use anyhow::{Context, Result};
use rusqlite::{params, Connection};
use serde_json::Value;
use std::{fs, path::Path};

pub struct Store { db: Connection }
#[derive(Debug)]
pub struct Session { pub id: i64, pub title: String, pub workspace: String }
impl Store {
    pub fn open(path: &Path) -> Result<Self> {
        if let Some(parent) = path.parent() { if !parent.as_os_str().is_empty() { fs::create_dir_all(parent)?; } }
        let db = Connection::open(path)?;
        db.execute_batch("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS sessions(id INTEGER PRIMARY KEY, title TEXT NOT NULL, workspace TEXT NOT NULL, history TEXT NOT NULL);")?;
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
