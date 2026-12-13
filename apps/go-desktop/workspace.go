package main

import (
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"unicode/utf8"
)

const maxFile = 128 << 10

type Workspace struct {
	Root  string
	Graph *Graph
}

func openWorkspace(root string) (*Workspace, error) {
	if root == "" {
		return nil, nil
	}
	abs, e := filepath.Abs(root)
	if e != nil {
		return nil, e
	}
	abs, e = filepath.EvalSymlinks(abs)
	if e != nil {
		return nil, e
	}
	st, e := os.Stat(abs)
	if e != nil {
		return nil, e
	}
	if !st.IsDir() {
		return nil, errors.New("not a directory")
	}
	return &Workspace{Root: abs}, nil
}
func (w *Workspace) resolve(p string, missing bool) (string, error) {
	if p == "." || p == "" {
		if missing {
			return "", errors.New("file required")
		}
		return w.Root, nil
	}
	if filepath.IsAbs(p) || filepath.VolumeName(p) != "" || strings.Contains(p, ":") {
		return "", errors.New("relative path required")
	}
	p = strings.ReplaceAll(p, "\\", "/")
	parts := strings.Split(p, "/")
	cur := w.Root
	for i, part := range parts {
		if part == "" || part == "." || part == ".." || strings.EqualFold(part, ".git") || strings.HasSuffix(part, ".") || strings.HasSuffix(part, " ") || strings.ContainsRune(part, 0) {
			return "", errors.New("restricted path")
		}
		upper := strings.ToUpper(strings.Split(part, ".")[0])
		if upper == "CON" || upper == "PRN" || upper == "AUX" || upper == "NUL" || upper == "CONIN$" || upper == "CONOUT$" || (len(upper) == 4 && (strings.HasPrefix(upper, "COM") || strings.HasPrefix(upper, "LPT")) && upper[3] >= '1' && upper[3] <= '9') {
			return "", errors.New("device path rejected")
		}
		cur = filepath.Join(cur, part)
		st, e := os.Lstat(cur)
		if e != nil {
			if missing && i == len(parts)-1 && os.IsNotExist(e) {
				return cur, nil
			}
			return "", e
		}
		if st.Mode()&os.ModeSymlink != 0 {
			return "", errors.New("symbolic links rejected")
		}
		actual, e := filepath.EvalSymlinks(cur)
		if e != nil {
			return "", e
		}
		rel, e := filepath.Rel(w.Root, actual)
		if e != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
			return "", errors.New("path escapes workspace")
		}
		if !strings.EqualFold(filepath.Clean(actual), filepath.Clean(cur)) {
			return "", errors.New("redirected path rejected")
		}
	}
	return cur, nil
}
func (w *Workspace) read(p string) (string, error) {
	target, e := w.resolve(p, false)
	if e != nil {
		return "", e
	}
	st, e := os.Stat(target)
	if e != nil {
		return "", e
	}
	if !st.Mode().IsRegular() {
		return "", errors.New("not regular file")
	}
	f, e := os.Open(target)
	if e != nil {
		return "", e
	}
	defer f.Close()
	b, e := io.ReadAll(io.LimitReader(f, maxFile+1))
	if e != nil {
		return "", e
	}
	if len(b) > maxFile || !utf8.Valid(b) || strings.ContainsRune(string(b), 0) {
		return "", errors.New("file is too large or not UTF-8 text")
	}
	return string(b), nil
}
func (w *Workspace) list(p string) (string, error) {
	path, e := w.resolve(p, false)
	if e != nil {
		return "", e
	}
	f, e := os.Open(path)
	if e != nil {
		return "", e
	}
	defer f.Close()
	entries, e := f.ReadDir(201)
	if e != nil && e != io.EOF {
		return "", e
	}
	out := []string{}
	for _, x := range entries {
		if strings.EqualFold(x.Name(), ".git") {
			continue
		}
		if len(out) == 200 {
			out = append(out, "[truncated]")
			break
		}
		name := x.Name()
		if x.IsDir() {
			name += "/"
		}
		out = append(out, name)
	}
	sort.Strings(out)
	return strings.Join(out, "\n"), nil
}
func (w *Workspace) readSource(p string, start, count int) (string, error) {
	if start < 1 || count < 1 || count > 120 {
		return "", errors.New("invalid line range")
	}
	s, e := w.read(p)
	if e != nil {
		return "", e
	}
	lines := strings.Split(s, "\n")
	if start > len(lines) {
		return "", errors.New("line out of range")
	}
	var out strings.Builder
	for i := start - 1; i < len(lines) && i < start-1+count; i++ {
		line := fmt.Sprintf("%d: %s\n", i+1, lines[i])
		if out.Len()+len(line) > 16<<10 {
			out.WriteString("[truncated]")
			break
		}
		out.WriteString(line)
	}
	return out.String(), nil
}
func (w *Workspace) preview(p, s string) (string, bool, error) {
	if len(s) > maxFile || !utf8.ValidString(s) || strings.ContainsRune(s, 0) {
		return "", false, errors.New("invalid replacement text")
	}
	target, e := w.resolve(p, true)
	if e != nil {
		return "", false, e
	}
	_, e = os.Stat(target)
	if os.IsNotExist(e) {
		return "", false, nil
	}
	if e != nil {
		return "", false, e
	}
	old, e := w.read(p)
	return old, true, e
}
func (w *Workspace) write(p, s, old string, exists bool) (string, error) {
	current, found, e := w.preview(p, s)
	if e != nil {
		return "", e
	}
	if current != old || exists != found {
		return "", errors.New("file changed since approval")
	}
	target, e := w.resolve(p, true)
	if e != nil {
		return "", e
	}
	mode := fs.FileMode(0600)
	if exists {
		st, e := os.Stat(target)
		if e != nil {
			return "", e
		}
		mode = st.Mode().Perm()
	}
	tmp, e := os.CreateTemp(filepath.Dir(target), ".rimeforge-*")
	if e != nil {
		return "", e
	}
	defer os.Remove(tmp.Name())
	if e = tmp.Chmod(mode); e == nil {
		_, e = tmp.WriteString(s)
	}
	if e == nil {
		e = tmp.Sync()
	}
	closeErr := tmp.Close()
	if e == nil {
		e = closeErr
	}
	if e != nil {
		return "", e
	}
	current, found, e = w.preview(p, s)
	if e != nil || current != old || found != exists {
		return "", errors.New("file changed before replacement")
	}
	if exists {
		e = os.Rename(tmp.Name(), target)
	} else {
		e = os.Link(tmp.Name(), target)
	}
	if e != nil {
		return "", e
	}
	return fmt.Sprintf("Wrote %d bytes to %s", len(s), p), nil
}

type Symbol struct {
	Path              string
	Line              int
	Name, Declaration string
}
type Graph struct {
	Symbols        []Symbol
	Files, Skipped int
	Truncated      bool
}

var declaration = regexp.MustCompile(`^\s*(?:(?:pub|export|public|private|static|async|unsafe)\s+)*(?:fn|func|def|class|struct|enum|trait|interface|type|function|const|mod)\s+([A-Za-z_][A-Za-z0-9_]*)`)
var secret = regexp.MustCompile(`(?i)-----BEGIN [^-]*PRIVATE KEY-----|(?:gh[pousr]_[A-Za-z0-9]{30,}|sk-[A-Za-z0-9_-]{24,}|AKIA[A-Z0-9]{16})|(?:api[_-]?key|password|secret|access[_-]?token)\s*[:=]\s*["'][^"']{12,}["']`)
var word = regexp.MustCompile(`[A-Za-z_][A-Za-z0-9_]*`)

func excluded(n string) bool {
	n = strings.ToLower(n)
	return strings.HasPrefix(n, ".") || strings.HasPrefix(n, "secret") || strings.HasPrefix(n, "credential") || strings.HasSuffix(n, ".lock") || strings.Contains(n, ".generated.") || strings.Contains(n, ".min.") || strings.Contains("|node_modules|vendor|target|dist|build|bin|obj|coverage|generated|venv|__pycache__|", "|"+n+"|")
}
func (w *Workspace) index() (Graph, error) {
	g := Graph{}
	visited, bytes := 0, 0
	e := filepath.WalkDir(w.Root, func(p string, d fs.DirEntry, e error) error {
		if e != nil {
			g.Skipped++
			return nil
		}
		visited++
		if visited > 100000 || g.Files >= 4000 || bytes >= 32<<20 || len(g.Symbols) >= 40000 {
			g.Truncated = true
			return filepath.SkipAll
		}
		if p == w.Root {
			return nil
		}
		if excluded(d.Name()) {
			if d.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		if !d.Type().IsRegular() {
			return nil
		}
		ext := strings.ToLower(filepath.Ext(p))
		if !strings.Contains("|.go|.rs|.py|.ts|.tsx|.js|.cs|.cpp|.h|.java|.kt|.zig|.swift|.lua|.rb|.sh|.sql|.proto|.md|.toml|.yaml|.yml|", "|"+ext+"|") {
			return nil
		}
		rel, e := filepath.Rel(w.Root, p)
		if e != nil {
			return nil
		}
		rel = filepath.ToSlash(rel)
		text, e := w.read(rel)
		if e != nil || secret.MatchString(text) {
			g.Skipped++
			return nil
		}
		bytes += len(text)
		g.Files++
		count := 0
		for i, line := range strings.Split(text, "\n") {
			m := declaration.FindStringSubmatch(line)
			if len(m) == 0 {
				continue
			}
			if count >= 512 || len(g.Symbols) >= 40000 {
				g.Truncated = true
				break
			}
			r := []rune(strings.TrimSpace(line))
			if len(r) > 240 {
				r = r[:240]
			}
			g.Symbols = append(g.Symbols, Symbol{rel, i + 1, m[1], string(r)})
			count++
		}
		return nil
	})
	return g, e
}
func (g *Graph) locate(query string) string {
	type hit struct {
		score  int
		symbol Symbol
	}
	q := word.FindAllString(strings.ToLower(query), 40)
	hits := []hit{}
	for _, s := range g.Symbols {
		score := 0
		for _, t := range q {
			if len(t) < 2 {
				continue
			}
			if strings.EqualFold(t, s.Name) {
				score += 12
			} else if strings.Contains(strings.ToLower(s.Name), t) {
				score += 4
			}
			if strings.Contains(strings.ToLower(s.Path), t) {
				score++
			}
		}
		if score > 0 {
			hits = append(hits, hit{score, s})
		}
	}
	sort.SliceStable(hits, func(i, j int) bool { return hits[i].score > hits[j].score })
	var b strings.Builder
	b.WriteString("Cached lexical candidates; verify current source.\n")
	for i, h := range hits {
		if i >= 8 {
			break
		}
		fmt.Fprintf(&b, "%s:%d %s\n", h.symbol.Path, h.symbol.Line, h.symbol.Declaration)
	}
	return b.String()
}
