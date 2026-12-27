package agent

import (
	"context"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"unicode"
)

// Small, read-only evidence selection for utility requests. The draft is never
// truncated to fit file evidence; no environment, credential or ignored cache
// content is included.
func (w *Workspace) Evidence(ctx context.Context, draft string, budget int) string {
	if budget < 300 {
		return ""
	}
	names := strings.FieldsFunc(strings.ToLower(draft), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) && r != '_' })
	terms := map[string]bool{}
	for _, s := range names {
		if len(s) >= 4 && !strings.Contains(" with from this that should when then make need file code project ", " "+s+" ") {
			terms[s] = true
		}
	}
	type candidate struct {
		path  string
		score int
	}
	var files []candidate
	visited := 0
	filepath.WalkDir(w.Root, func(p string, d fs.DirEntry, e error) error {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		if e != nil {
			return nil
		}
		visited++
		if visited > 5000 {
			return fs.SkipAll
		}
		rel, _ := filepath.Rel(w.Root, p)
		name := strings.ToLower(d.Name())
		if d.IsDir() && (sensitive(rel) || name == "node_modules" || name == "dist" || name == "build" || name == "vendor" || name == ".venv") {
			return filepath.SkipDir
		}
		if d.IsDir() || d.Type()&os.ModeSymlink != 0 || sensitive(rel) {
			return nil
		}
		score := 0
		for term := range terms {
			if strings.Contains(strings.ToLower(rel), term) {
				score += 2
			}
		}
		if name == "agents.md" || name == "readme.md" {
			score += 3
		}
		switch filepath.Ext(name) {
		case ".go", ".ts", ".tsx", ".js", ".py", ".rs", ".cs", ".java", ".kt", ".md", ".json", ".toml", ".yaml", ".yml":
		default:
			return nil
		}
		if score > 0 && name != "bun.lock" && name != "package-lock.json" {
			files = append(files, candidate{rel, score})
		}
		return nil
	})
	sort.SliceStable(files, func(i, j int) bool { return files[i].score > files[j].score })
	var out strings.Builder
	for i, c := range files {
		if i >= 6 || estimate(out.String()) >= budget-200 {
			break
		}
		p, e := w.resolve(c.path, false)
		if e != nil {
			continue
		}
		f, e := os.Open(p)
		if e != nil {
			continue
		}
		info, e := f.Stat()
		if e != nil || !info.Mode().IsRegular() {
			f.Close()
			continue
		}
		b, e := io.ReadAll(io.LimitReader(f, 480))
		f.Close()
		if e != nil || strings.IndexByte(string(b), 0) >= 0 {
			continue
		}
		snippet := fmt.Sprintf("%s:\n%s\n", c.path, b)
		if estimate(out.String()+snippet) > budget {
			break
		}
		out.WriteString(snippet)
	}
	return out.String()
}
