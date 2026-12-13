package main

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"time"
)

type Memory struct {
	Category string `json:"category"`
	Text     string `json:"text"`
}
type Session struct {
	ID, Title, Workspace string
	History              []Message
	Updated              time.Time
}
type Store struct{ Root string }

func newStore() (Store, error) {
	dir, e := os.UserConfigDir()
	if e != nil {
		return Store{}, e
	}
	s := Store{filepath.Join(dir, "RimeForgeGo")}
	return s, os.MkdirAll(s.Root, 0700)
}
func id() string {
	var b [16]byte
	if _, e := rand.Read(b[:]); e != nil {
		panic(e)
	}
	return hex.EncodeToString(b[:])
}
func validID(s string) bool { _, e := hex.DecodeString(s); return len(s) == 32 && e == nil }
func saveJSON(path string, v any) error {
	b, e := json.Marshal(v)
	if e != nil {
		return e
	}
	f, e := os.CreateTemp(filepath.Dir(path), ".tmp-*")
	if e != nil {
		return e
	}
	defer os.Remove(f.Name())
	_, e = f.Write(b)
	if e == nil {
		e = f.Sync()
	}
	ce := f.Close()
	if e == nil {
		e = ce
	}
	if e != nil {
		return e
	}
	return os.Rename(f.Name(), path)
}
func loadJSON(path string, v any) error {
	b, e := os.ReadFile(path)
	if e != nil {
		return e
	}
	return json.Unmarshal(b, v)
}
func (s Store) save(v *Session) error {
	if !validID(v.ID) {
		return errors.New("invalid session ID")
	}
	v.Updated = time.Now()
	return saveJSON(filepath.Join(s.Root, "session-"+v.ID+".json"), v)
}
func (s Store) load(key string) (Session, error) {
	v := Session{}
	if !validID(key) {
		return v, errors.New("invalid session ID")
	}
	e := loadJSON(filepath.Join(s.Root, "session-"+key+".json"), &v)
	return v, e
}
func (s Store) sessions() ([]Session, error) {
	d, e := os.ReadDir(s.Root)
	if e != nil {
		return nil, e
	}
	out := []Session{}
	for _, f := range d {
		n := f.Name()
		if strings.HasPrefix(n, "session-") && strings.HasSuffix(n, ".json") {
			key := strings.TrimSuffix(strings.TrimPrefix(n, "session-"), ".json")
			v, e := s.load(key)
			if e != nil {
				return nil, e
			}
			out = append(out, v)
		}
	}
	return out, nil
}
func (s Store) memory() ([]Memory, error) {
	var m []Memory
	e := loadJSON(filepath.Join(s.Root, "memory.json"), &m)
	if os.IsNotExist(e) {
		e = nil
	}
	return m, e
}
func (s Store) remember(category, text string) error {
	text = strings.TrimSpace(text)
	if (category != "instruction" && category != "fact" && category != "lesson") || text == "" || len([]rune(text)) > 2000 {
		return errors.New("invalid memory")
	}
	m, e := s.memory()
	if e != nil {
		return e
	}
	for _, v := range m {
		if v.Category == category && v.Text == text {
			return nil
		}
	}
	m = append(m, Memory{category, text})
	return saveJSON(filepath.Join(s.Root, "memory.json"), m)
}
func (s Store) forget(index int) error {
	m, e := s.memory()
	if e != nil {
		return e
	}
	if index < 0 || index >= len(m) {
		return errors.New("invalid memory index")
	}
	m = append(m[:index], m[index+1:]...)
	return saveJSON(filepath.Join(s.Root, "memory.json"), m)
}
func (s Store) graphPath(root string) string {
	h := sha256.Sum256([]byte(root))
	return filepath.Join(s.Root, "graph-"+hex.EncodeToString(h[:])+".json")
}
func (s Store) saveGraph(w *Workspace, g Graph) error { return saveJSON(s.graphPath(w.Root), g) }
func (s Store) loadGraph(w *Workspace) error {
	var g Graph
	e := loadJSON(s.graphPath(w.Root), &g)
	if os.IsNotExist(e) {
		return nil
	}
	if e == nil {
		w.Graph = &g
	}
	return e
}
