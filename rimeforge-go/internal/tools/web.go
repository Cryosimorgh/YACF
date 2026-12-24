package tools

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"rimeforge-go/internal/llm"
)

var (
	htmlTagRe   = regexp.MustCompile(`<script[\s\S]*?</script>|<style[\s\S]*?</style>|<[^>]+>`)
	newlineRe   = regexp.MustCompile(`[ \t]+\n`)
	multiNewlRe = regexp.MustCompile(`\n{3,}`)

	ddgResultRe = regexp.MustCompile(`<a\b[^>]*class="result__a"[^>]*>([\s\S]*?)</a>`)
	ddgSnipRe   = regexp.MustCompile(`<a\b[^>]*class="result__snippet"[^>]*>([\s\S]*?)</a>`)
	ddgHrefRe   = regexp.MustCompile(`href="([^"]+)"`)
	ddgUddgRe   = regexp.MustCompile(`uddg=([^&"]+)`)
	ddgTitleRe  = regexp.MustCompile(`<title>([\s\S]*?)</title>`)
	// Lite-endpoint result links: <a ... href="url">title</a> (plain markup).
	liteLinkRe = regexp.MustCompile(`(?s)<a\b[^>]*href="([^"]+)"[^>]*>([^<]{4,200})</a>`)
)

// RegisterWeb adds the web_fetch tool.
func RegisterWeb(r *Registry) {
	client := &http.Client{Timeout: 30 * time.Second}

	r.Add(Tool{
		Def: llm.ToolDef{
			Name:        "web_fetch",
			Description: "Fetch a URL and return its content as plain text (HTML tags stripped).",
			Parameters: json.RawMessage(`{
  "type": "object",
  "properties": {
    "url": {"type": "string"}
  },
  "required": ["url"]
}`),
		},
		Invoke: func(ctx context.Context, args json.RawMessage) (string, error) {
			var a struct {
				URL string `json:"url"`
			}
			if err := DecodeArgs(args, &a); err != nil {
				return "", err
			}
			out, err := fetchURL(ctx, client, a.URL)
			return out, err
		},
	})

	r.Add(Tool{
		Def: llm.ToolDef{
			Name:        "web_search",
			Description: "Search the web (DuckDuckGo) and return top results with titles, URLs, and snippets. No API key needed.",
			Parameters: json.RawMessage(`{
  "type": "object",
  "properties": {
    "query": {"type": "string", "description": "Search query"},
    "count": {"type": "integer", "description": "Max results (default 8)"}
  },
  "required": ["query"]
}`),
		},
		Invoke: func(ctx context.Context, args json.RawMessage) (string, error) {
			var a struct {
				Query string `json:"query"`
				Count int    `json:"count"`
			}
			if err := DecodeArgs(args, &a); err != nil {
				return "", err
			}
			if a.Count <= 0 || a.Count > 20 {
				a.Count = 8
			}
			body, err := ddgSearch(ctx, client, a.Query, a.Count)
			if err != nil {
				return "", err
			}
			if body == "" {
				return "(no results found)", nil
			}
			return capOutput(body), nil
		},
	})
}

// RegisterAll adds the full standard tool set: filesystem, shell, web
// fetch/search, and clarify (when a clarify callback is provided).
func RegisterAll(r *Registry, workDir string, clarify func(context.Context, Question) (string, error)) {
	RegisterFS(r, workDir)
	RegisterShell(r, workDir)
	RegisterWeb(r)
	if clarify != nil {
		RegisterClarify(r, clarify)
	}
}

// fetchURL GETs a URL and returns its text content (HTML stripped).
func fetchURL(ctx context.Context, client *http.Client, url string) (string, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("User-Agent", "rimeforge-go/0.1")
	resp, err := client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		return fmt.Sprintf("HTTP %s", resp.Status), nil
	}
	b, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if err != nil {
		return "", err
	}
	ct := resp.Header.Get("Content-Type")
	s := string(b)
	if strings.Contains(ct, "html") {
		s = htmlTagRe.ReplaceAllString(s, " ")
		s = newlineRe.ReplaceAllString(s, "$1")
		s = multiNewlRe.ReplaceAllString(s, "\n\n")
	}
	return strings.TrimSpace(s), nil
}

// ddgSearch queries DuckDuckGo's HTML endpoint and formats the results.
func ddgSearch(ctx context.Context, client *http.Client, query string, count int) (string, error) {
	body, err := fetchURL(ctx, client, "https://html.duckduckgo.com/html/?q="+url.QueryEscape(query))
	if err != nil {
		return "", err
	}
	if strings.Contains(body, "No results") || !ddgResultRe.MatchString(body) {
		// Fall back to the lite endpoint.
		body, err = fetchURL(ctx, client, "https://lite.duckduckgo.com/lite/?q="+url.QueryEscape(query))
		if err != nil {
			return "", err
		}
	}
	var snippets []string
	for _, m := range ddgSnipRe.FindAllStringSubmatch(body, -1) {
		snippets = append(snippets, m[1])
	}
	var sb strings.Builder
	n := 0
	for _, m := range ddgResultRe.FindAllStringSubmatch(body, -1) {
		if n >= count {
			break
		}
		title := strings.TrimSpace(stripTags(m[1]))
		href := ddgHrefRe.FindStringSubmatch(m[0])
		raw := ""
		if len(href) > 1 {
			raw = href[1]
		}
		// DuckDuckGo wraps result URLs in a redirect link carrying uddg=.
		if u := ddgUddgRe.FindStringSubmatch(raw); len(u) > 1 {
			if dec, derr := url.QueryUnescape(u[1]); derr == nil {
				raw = dec
			}
		}
		raw = strings.TrimPrefix(raw, "//")
		if !strings.Contains(raw, "://") {
			raw = "https://" + raw
		}
		snip := ""
		if n < len(snippets) {
			snip = strings.TrimSpace(stripTags(snippets[n]))
		}
		n++
		fmt.Fprintf(&sb, "%d. %s\n   %s\n", n, title, raw)
		if snip != "" {
			fmt.Fprintf(&sb, "   %s\n", snip)
		}
		sb.WriteString("\n")
	}
	return strings.TrimRight(sb.String(), "\n"), nil
}

// stripTags removes HTML tags from a string.
func stripTags(s string) string {
	s = htmlTagRe.ReplaceAllString(s, " ")
	s = ddgTitleRe.ReplaceAllString(s, "")
	return s
}
