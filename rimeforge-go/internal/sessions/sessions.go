// Package sessions persists chat sessions to disk (~/.rimeforge-go/sessions)
// so the GUI keeps its history across runs. Each session is one JSON file.
package sessions

import (
	"crypto/rand"
	"encoding/json"
	"fmt"

	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"rimeforge-go/internal/config"
	"rimeforge-go/internal/llm"
)



// Mode is a session's interaction mode.
type Mode string

const (
	ModePlan Mode = "plan"
	ModeAct  Mode = "act"
)

// FileStatus is one tracked file entry (file tracking).
type FileStatus struct {
	Status string `json:"status"` // read | created | modified | deleted
	At     int64  `json:"at"`     // unix ms
}

// Session is one persisted conversation.
type Session struct {
	ID        string                    `json:"id"`
	Title     string                    `json:"title"`
	Mode      Mode                      `json:"mode"`
	WorkDir   string                    `json:"workDir,omitempty"`
	CreatedAt int64                     `json:"createdAt"`
	UpdatedAt int64                     `json:"updatedAt"`
	Messages  []llm.Message             `json:"messages"`
	Files     map[string]*FileStatus    `json:"files,omitempty"`
}

// Info is the lightweight listing form of a session.
type Info struct {
	ID        string  `json:"id"`
	Title     string  `json:"title"`
	Mode      Mode    `json:"mode"`
	UpdatedAt int64   `json:"updatedAt"`
	Turns     int     `json:"turns"`
	FileCount int     `json:"fileCount"`
}

// Store keeps sessions on disk.
type Store struct {
	dir string
}

// Open returns a Store rooted at ~/.rimeforge-go/sessions.
func Open() (*Store, error) {
	d, err := config.Dir()
	if err != nil {
		return nil, err
	}
	dir := filepath.Join(d, "sessions")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	return &Store{dir: dir}, nil
}

// OpenIn is a Store rooted at dir (used by tests).
func OpenIn(dir string) (*Store, error) {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	return &Store{dir: dir}, nil
}

func pathFor(dir, id string) string {
	return filepath.Join(dir, id+".json")
}

// Create writes a brand-new empty session in the given mode.
func (s *Store) Create(mode Mode) (*Session, error) {
	now := time.Now()
	id := now.Format("20060102-150405") + "-" + randomID()
	ses := &Session{
		ID:        id,
		Mode:      mode,
		CreatedAt: now.UnixMilli(),
		UpdatedAt: now.UnixMilli(),
		Files:     map[string]*FileStatus{},
	}
	if err := s.save(ses); err != nil {
		return nil, err
	}
	return ses, nil
}

// Load reads one session.
func (s *Store) Load(id string) (*Session, error) {
	b, err := os.ReadFile(pathFor(s.dir, id))
	if err != nil {
		return nil, err
	}
	var ses Session
	if err := json.Unmarshal(b, &ses); err != nil {
		return nil, err
	}
	if ses.Files == nil {
		ses.Files = map[string]*FileStatus{}
	}
	return &ses, nil
}

// List returns session infos, newest first.
func (s *Store) List() []Info {
	entries, err := os.ReadDir(s.dir)
	if err != nil {
		return nil
	}
	var out []Info
	for _, e := range entries {
		if e.IsDir() || !strings.HasSuffix(e.Name(), ".json") {
			continue
		}
		id := strings.TrimSuffix(e.Name(), ".json")
		ses, err := s.Load(id)
		if err != nil {
			continue
		}
		out = append(out, Info{
			ID:        ses.ID,
			Title:     ses.Title,
			Mode:      ses.Mode,
			UpdatedAt: ses.UpdatedAt,
			Turns:     turnsOf(ses),
			FileCount: len(ses.Files),
		})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].UpdatedAt > out[j].UpdatedAt })
	return out
}

// Save persists a session, stamping its title from the first user prompt if
// it still has none, and updating the updated-at stamp.
func (s *Store) Save(ses *Session) error {
	ses.UpdatedAt = time.Now().UnixMilli()
	if ses.Title == "" {
		ses.Title = AutoTitle(ses.Messages)
	}
	return s.save(ses)
}

// Delete removes a session file.
func (s *Store) Delete(id string) error {
	err := os.Remove(pathFor(s.dir, id))
	if err != nil && !os.IsNotExist(err) {
		return err
	}
	return nil
}

func (s *Store) save(ses *Session) error {
	b, err := json.MarshalIndent(ses, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(pathFor(s.dir, ses.ID), b, 0o600)
}

// AutoTitle derives a session title from the first user prompt.
func AutoTitle(msgs []llm.Message) string {
	for _, m := range msgs {
		if m.Role == llm.RoleUser && strings.TrimSpace(m.Text) != "" {
			t := strings.Join(strings.Fields(m.Text), " ")
			if len(t) > 60 {
				t = t[:60] + "…"
			}
			return t
		}
	}
	return "New session"
}

func turnsOf(ses *Session) int {
	n := 0
	for _, m := range ses.Messages {
		if m.Role == llm.RoleUser && m.Text != "" {
			n++
		}
	}
	return n
}

// randomID returns a short random hex suffix.
func randomID() string {
	var b [4]byte
	if _, err := rand.Read(b[:]); err != nil {
		return fmt.Sprintf("%08x", time.Now().UnixNano()) // deterministic fallback
	}
	return fmt.Sprintf("%x", b[:])
}
