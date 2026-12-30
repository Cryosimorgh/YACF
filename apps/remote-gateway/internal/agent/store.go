package agent

import (
	"bytes"
	"compress/gzip"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"time"
	"unicode/utf8"

	_ "github.com/ncruces/go-sqlite3/driver"
	_ "github.com/ncruces/go-sqlite3/embed"
)

type Store struct{ db *sql.DB }
type Session struct {
	ID                        int64
	Workspace, Title, Updated string
	TaskText                  string
	TotalCost                 float64
	TokensIn                  int
	TokensOut                 int
	CacheWrites               int
	CacheReads                int
	IsFavorited               bool
	ModelID                   string
	Created                   string
}

// UpdateSessionMetadata updates the metadata fields for a session.
func (s *Store) UpdateSessionMetadata(sessionID int64, taskText string, tokensIn, tokensOut, cacheWrites, cacheReads int, totalCost float64, modelID string) error {
	_, err := s.db.Exec(`
		UPDATE sessions 
		SET task_text=?, tokens_in=?, tokens_out=?, cache_writes=?, cache_reads=?, total_cost=?, model_id=?, updated=?
		WHERE id=?`,
		taskText, tokensIn, tokensOut, cacheWrites, cacheReads, totalCost, modelID, time.Now().UTC().Format(time.RFC3339), sessionID)
	return err
}

// ToggleFavorite toggles the favorite status of a session.
func (s *Store) ToggleFavorite(sessionID int64, favorited bool) error {
	_, err := s.db.Exec("UPDATE sessions SET is_favorited=? WHERE id=?", favorited, sessionID)
	return err
}

// SearchSessions searches sessions by task text.
func (s *Store) SearchSessions(workspace, query string, limit int) ([]Session, error) {
	if limit <= 0 {
		limit = 20
	}
	rows, err := s.db.Query(`
		SELECT id, workspace, title, updated, COALESCE(task_text,''), COALESCE(total_cost,0), 
		       COALESCE(tokens_in,0), COALESCE(tokens_out,0), COALESCE(cache_writes,0), 
		       COALESCE(cache_reads,0), COALESCE(is_favorited,0), COALESCE(model_id,''), COALESCE(created,'')
		FROM sessions 
		WHERE workspace=? AND (task_text LIKE ? OR title LIKE ?)
		ORDER BY updated DESC LIMIT ?`,
		workspace, "%"+query+"%", "%"+query+"%", limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return scanSessions(rows)
}

// GetFavorites returns favorited sessions.
func (s *Store) GetFavorites(workspace string) ([]Session, error) {
	rows, err := s.db.Query(`
		SELECT id, workspace, title, updated, COALESCE(task_text,''), COALESCE(total_cost,0), 
		       COALESCE(tokens_in,0), COALESCE(tokens_out,0), COALESCE(cache_writes,0), 
		       COALESCE(cache_reads,0), COALESCE(is_favorited,0), COALESCE(model_id,''), COALESCE(created,'')
		FROM sessions 
		WHERE workspace=? AND is_favorited=1
		ORDER BY updated DESC LIMIT 50`,
		workspace)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return scanSessions(rows)
}

func scanSessions(rows *sql.Rows) ([]Session, error) {
	var sessions []Session
	for rows.Next() {
		var s Session
		var fav int
		err := rows.Scan(&s.ID, &s.Workspace, &s.Title, &s.Updated, &s.TaskText, &s.TotalCost,
			&s.TokensIn, &s.TokensOut, &s.CacheWrites, &s.CacheReads, &fav, &s.ModelID, &s.Created)
		if err != nil {
			return nil, err
		}
		s.IsFavorited = fav == 1
		sessions = append(sessions, s)
	}
	return sessions, rows.Err()
}

func OpenStore(dir string) (*Store, error) {
	if e := os.MkdirAll(dir, 0700); e != nil {
		return nil, e
	}
	file := filepath.Join(dir, "agent.sqlite")
	// Ensure new databases are private even before SQLite opens them.
	f, e := os.OpenFile(file, os.O_CREATE|os.O_RDWR, 0600)
	if e != nil {
		return nil, e
	}
	f.Close()
	db, e := sql.Open("sqlite3", file)
	if e != nil {
		return nil, e
	}
	db.SetMaxOpenConns(1)
	_, e = db.Exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS profiles(name TEXT PRIMARY KEY, data TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS sessions(id INTEGER PRIMARY KEY, workspace TEXT NOT NULL, title TEXT NOT NULL, updated TEXT NOT NULL, task_text TEXT, total_cost REAL DEFAULT 0, tokens_in INTEGER DEFAULT 0, tokens_out INTEGER DEFAULT 0, cache_writes INTEGER DEFAULT 0, cache_reads INTEGER DEFAULT 0, is_favorited INTEGER DEFAULT 0, model_id TEXT, created TEXT);
 CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, session INTEGER NOT NULL, data TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS messages_session ON messages(session,id);
 CREATE TABLE IF NOT EXISTS reasoning(id INTEGER PRIMARY KEY, session INTEGER NOT NULL, turn INTEGER NOT NULL, data BLOB NOT NULL);
 CREATE INDEX IF NOT EXISTS reasoning_session ON reasoning(session,id);
 CREATE TABLE IF NOT EXISTS summaries(session INTEGER PRIMARY KEY, through_id INTEGER NOT NULL, data TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, session INTEGER NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL, created TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS events_session ON events(session,id);
 `)
	if e != nil {
		db.Close()
		return nil, e
	}
	// Migration: add new columns if they don't exist (for existing databases)
	migrateColumns(db)
	return &Store{db}, nil
}

// migrateColumns adds new columns to existing sessions table if they don't exist.
func migrateColumns(db *sql.DB) {
	// Check if task_text column exists
	var count int
	db.QueryRow("SELECT COUNT(*) FROM pragma_table_info('sessions') WHERE name='task_text'").Scan(&count)
	if count == 0 {
		db.Exec("ALTER TABLE sessions ADD COLUMN task_text TEXT")
		db.Exec("ALTER TABLE sessions ADD COLUMN total_cost REAL DEFAULT 0")
		db.Exec("ALTER TABLE sessions ADD COLUMN tokens_in INTEGER DEFAULT 0")
		db.Exec("ALTER TABLE sessions ADD COLUMN tokens_out INTEGER DEFAULT 0")
		db.Exec("ALTER TABLE sessions ADD COLUMN cache_writes INTEGER DEFAULT 0")
		db.Exec("ALTER TABLE sessions ADD COLUMN cache_reads INTEGER DEFAULT 0")
		db.Exec("ALTER TABLE sessions ADD COLUMN is_favorited INTEGER DEFAULT 0")
		db.Exec("ALTER TABLE sessions ADD COLUMN model_id TEXT")
		db.Exec("ALTER TABLE sessions ADD COLUMN created TEXT")
	}
}
func (s *Store) Close() error { return s.db.Close() }
func (s *Store) SaveProfile(p Profile) error {
	b, e := json.Marshal(p)
	if e != nil {
		return e
	}
	_, e = s.db.Exec("INSERT INTO profiles(name,data) VALUES(?,?) ON CONFLICT(name) DO UPDATE SET data=excluded.data", p.Name, b)
	return e
}
func (s *Store) Profiles() ([]Profile, error) {
	rows, e := s.db.Query("SELECT data FROM profiles ORDER BY name")
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	var ps []Profile
	for rows.Next() {
		var b []byte
		var p Profile
		if e = rows.Scan(&b); e != nil {
			return nil, e
		}
		if e = json.Unmarshal(b, &p); e != nil {
			return nil, e
		}
		ps = append(ps, p)
	}
	return ps, rows.Err()
}
func (s *Store) NewSession(workspace, title string) (int64, error) {
	r, e := s.db.Exec("INSERT INTO sessions(workspace,title,updated) VALUES(?,?,?)", workspace, title, time.Now().UTC().Format(time.RFC3339))
	if e != nil {
		return 0, e
	}
	return r.LastInsertId()
}
func (s *Store) Sessions(workspace string) ([]Session, error) {
	rows, e := s.db.Query("SELECT id,workspace,title,updated FROM sessions WHERE workspace=? ORDER BY updated DESC,id DESC LIMIT 100", workspace)
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	var a []Session
	for rows.Next() {
		var ss Session
		if e = rows.Scan(&ss.ID, &ss.Workspace, &ss.Title, &ss.Updated); e != nil {
			return nil, e
		}
		a = append(a, ss)
	}
	return a, rows.Err()
}
func (s *Store) Append(id int64, m Message) (int64, error) {
	b, e := json.Marshal(m)
	if e != nil {
		return 0, e
	}
	tx, e := s.db.Begin()
	if e != nil {
		return 0, e
	}
	defer tx.Rollback()
	r, e := tx.Exec("INSERT INTO messages(session,data) VALUES(?,?)", id, b)
	if e != nil {
		return 0, e
	}
	if _, e = tx.Exec("UPDATE sessions SET updated=? WHERE id=?", time.Now().UTC().Format(time.RFC3339), id); e != nil {
		return 0, e
	}
	if m.Role == "user" {
		title := []rune(m.Content)
		if len(title) > 80 {
			title = title[:80]
		}
		if _, e = tx.Exec("UPDATE sessions SET title=? WHERE id=? AND title='New task'", string(title), id); e != nil {
			return 0, e
		}
	}
	n, e := r.LastInsertId()
	if e != nil {
		return 0, e
	}
	return n, tx.Commit()
}

type StoredMessage struct {
	ID int64
	Message
}

func (s *Store) Messages(id, after int64) ([]StoredMessage, error) {
	rows, e := s.db.Query("SELECT id,data FROM messages WHERE session=? AND id>? ORDER BY id", id, after)
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	var out []StoredMessage
	for rows.Next() {
		var m StoredMessage
		var b []byte
		if e = rows.Scan(&m.ID, &b); e != nil {
			return nil, e
		}
		if e = json.Unmarshal(b, &m.Message); e != nil {
			return nil, e
		}
		out = append(out, m)
	}
	return out, rows.Err()
}
func (s *Store) Summary(id int64) (int64, string, error) {
	var through int64
	var text string
	e := s.db.QueryRow("SELECT through_id,data FROM summaries WHERE session=?", id).Scan(&through, &text)
	if errors.Is(e, sql.ErrNoRows) {
		return 0, "", nil
	}
	return through, text, e
}
func (s *Store) SaveSummary(id, through int64, text string) error {
	_, e := s.db.Exec("INSERT INTO summaries(session,through_id,data) VALUES(?,?,?) ON CONFLICT(session) DO UPDATE SET through_id=excluded.through_id,data=excluded.data", id, through, text)
	return e
}
func (s *Store) WriteReason(id, turn int64, raw []byte) error {
	if len(raw) == 0 {
		return nil
	}
	if len(raw) > 64<<10 {
		return errors.New("reasoning page too large")
	}
	var b bytes.Buffer
	g := gzip.NewWriter(&b)
	if _, e := g.Write(raw); e != nil {
		return e
	}
	if e := g.Close(); e != nil {
		return e
	}
	_, e := s.db.Exec("INSERT INTO reasoning(session,turn,data) VALUES(?,?,?)", id, turn, b.Bytes())
	return e
}

type ReasonPage struct{ ID, Turn, CompressedBytes int64 }

func (s *Store) ReasonPages(id int64) ([]ReasonPage, error) {
	r, e := s.db.Query("SELECT id,turn,length(data) FROM reasoning WHERE session=? ORDER BY id DESC LIMIT 100", id)
	if e != nil {
		return nil, e
	}
	defer r.Close()
	var pages []ReasonPage
	for r.Next() {
		var p ReasonPage
		if e = r.Scan(&p.ID, &p.Turn, &p.CompressedBytes); e != nil {
			return nil, e
		}
		pages = append(pages, p)
	}
	return pages, r.Err()
}
func (s *Store) Reason(id, page int64) (string, error) {
	var b []byte
	if e := s.db.QueryRow("SELECT data FROM reasoning WHERE session=? AND id=?", id, page).Scan(&b); e != nil {
		return "", e
	}
	g, e := gzip.NewReader(bytes.NewReader(b))
	if e != nil {
		return "", e
	}
	defer g.Close()
	raw, e := io.ReadAll(io.LimitReader(g, 64<<10+1))
	if e != nil {
		return "", e
	}
	if len(raw) > 64<<10 {
		return "", fmt.Errorf("archive page exceeds limit")
	}
	return string(raw), nil
}

// Buffer at most one page per stream; flush small fragments on termination.
type ReasonWriter struct {
	store         *Store
	session, turn int64
	buf           []byte
}

func (s *Store) ReasonWriter(id, turn int64) *ReasonWriter {
	return &ReasonWriter{store: s, session: id, turn: turn}
}
func (w *ReasonWriter) Write(fragment string) error {
	input := []byte(fragment)
	for len(input) > 0 {
		n := min(16<<10-len(w.buf), len(input))
		// A reasoning page is independently decoded by the terminal.
		// Do not split a multibyte UTF-8 rune across two pages.
		for n > 0 && n < len(input) && !utf8.RuneStart(input[n]) {
			n--
		}
		if n == 0 {
			if e := w.Flush(); e != nil {
				return e
			}
			continue
		}
		w.buf = append(w.buf, input[:n]...)
		input = input[n:]
		if len(w.buf) == 16<<10 {
			if e := w.Flush(); e != nil {
				return e
			}
		}
	}
	return nil
}
func (w *ReasonWriter) Flush() error {
	if e := w.store.WriteReason(w.session, w.turn, w.buf); e != nil {
		return e
	}
	w.buf = w.buf[:0]
	return nil
}

// Event represents a structured lifecycle event for observability.
type Event struct {
	ID      int64
	Session int64
	Kind    string `json:"kind"`
	Data    any    `json:"data"`
	Created string `json:"created"`
}

// AppendEvent persists a structured event for a session.
func (s *Store) AppendEvent(session int64, kind string, data any) error {
	b, e := json.Marshal(data)
	if e != nil {
		return e
	}
	_, e = s.db.Exec("INSERT INTO events(session,kind,data,created) VALUES(?,?,?,?)",
		session, kind, string(b), time.Now().UTC().Format(time.RFC3339))
	return e
}

// Events retrieves structured events for a session, newest first.
func (s *Store) Events(session int64, limit int) ([]Event, error) {
	if limit <= 0 {
		limit = 50
	}
	rows, e := s.db.Query("SELECT id,session,kind,data,created FROM events WHERE session=? ORDER BY id DESC LIMIT ?", session, limit)
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	var out []Event
	for rows.Next() {
		var ev Event
		var b []byte
		if e = rows.Scan(&ev.ID, &ev.Session, &ev.Kind, &b, &ev.Created); e != nil {
			return nil, e
		}
		json.Unmarshal(b, &ev.Data)
		out = append(out, ev)
	}
	return out, rows.Err()
}

// SessionUsage aggregates token usage across all events for a session.
type SessionUsage struct {
	Requests         int
	PromptTokens     int
	CompletionTokens int
	TotalTokens      int
	CacheReadTokens  int
	CacheWriteTokens int
}

// AggregateUsage sums usage from all model.done events for a session.
func (s *Store) AggregateUsage(session int64) (SessionUsage, error) {
	var u SessionUsage
	rows, e := s.db.Query("SELECT data FROM events WHERE session=? AND kind='model.done'", session)
	if e != nil {
		return u, e
	}
	defer rows.Close()
	for rows.Next() {
		var b []byte
		if e = rows.Scan(&b); e != nil {
			return u, e
		}
		var data struct {
			Usage Usage `json:"usage"`
		}
		if e = json.Unmarshal(b, &data); e != nil {
			continue
		}
		u.Requests++
		u.PromptTokens += data.Usage.PromptTokens
		u.CompletionTokens += data.Usage.CompletionTokens
		u.TotalTokens += data.Usage.TotalTokens
		u.CacheReadTokens += data.Usage.CacheReadTokens
		u.CacheWriteTokens += data.Usage.CacheWriteTokens
	}
	return u, rows.Err()
}
