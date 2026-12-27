package main

import (
	"compress/gzip"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestMobileBandwidth(t *testing.T) {
	old := now
	defer func() { now = old }()
	clock := int64(100000)
	now = func() int64 { return clock }
	g := newGateway("desk", "phone", 120000, 90000)
	a := "11111111-1111-1111-1111-111111111111"
	b := "22222222-2222-2222-2222-222222222222"
	poll := func(id, content string) {
		body, _ := json.Marshal(snapshot{ID: id, Project: id, TaskID: "task", Phase: "streaming", Running: true,
			Messages: []message{{TS: 1, Text: content, Partial: true}}})
		req(t, g.desktop(), "POST", "/desktop/poll", "desk", string(body), 200)
	}
	content := strings.Repeat("Reasoning about project requirements and tools.\n", 3000)
	poll(a, content)
	poll(b, content)
	get := func(path, encoding, etag, token string) *httptest.ResponseRecorder {
		r := httptest.NewRequest("GET", path, nil)
		r.Header.Set("Authorization", "Bearer "+token)
		r.Header.Set("Accept-Encoding", encoding)
		r.Header.Set("If-None-Match", etag)
		w := httptest.NewRecorder()
		g.mobile().ServeHTTP(w, r)
		return w
	}
	parse := func(w *httptest.ResponseRecorder) []project {
		t.Helper()
		var reader io.Reader = w.Body
		if w.Header().Get("Content-Encoding") == "gzip" {
			z, err := gzip.NewReader(reader)
			if err != nil { t.Fatal(err) }
			defer z.Close()
			reader = z
		}
		var result []project
		if err := json.NewDecoder(reader).Decode(&result); err != nil { t.Fatal(err) }
		return result
	}
	raw := get("/projects", "", "", "phone")
	zipped := get("/projects", "gzip", "", "phone")
	rawSize, gzipSize := raw.Body.Len(), zipped.Body.Len()
	if zipped.Header().Get("Content-Encoding") != "gzip" || gzipSize >= rawSize/5 {
		t.Fatalf("gzip ineffective: raw=%d gzip=%d", rawSize, gzipSize)
	}
	if rows := parse(zipped); len(rows)!=2 || rows[0].Messages[0].Text!=content || rows[1].Messages[0].Text!=content {
		t.Fatal("legacy gzip lost data")
	}
	compact := get("/projects?transcript=none", "gzip", "", "phone")
	etag := compact.Header().Get("ETag")
	if etag=="" { t.Fatal("missing ETag") }
	if rows := parse(compact); len(rows)!=2 || len(rows[0].Messages)!=0 || len(rows[1].Messages)!=0 {
		t.Fatal("background monitoring received transcripts")
	}
	clock+=5000
	poll(a,content); poll(b,content)
	unchanged:=get("/projects?transcript=none","gzip",etag,"phone")
	if unchanged.Code!=http.StatusNotModified || unchanged.Body.Len()!=0 {t.Fatal("heartbeat downloaded unchanged snapshot")}
	selected:=get("/projects?transcript="+a,"gzip",etag,"phone")
	selectedTag:=selected.Header().Get("ETag")
	if rows:=parse(selected); len(rows)!=2 || rows[0].Messages[0].Text!=content || len(rows[1].Messages)!=0 {t.Fatal("selected transcript mismatch")}
	poll(a,content+"new token")
	updated:=get("/projects?transcript="+a,"gzip",selectedTag,"phone")
	if updated.Code!=200 || parse(updated)[0].Messages[0].Text!=content+"new token" {t.Fatal("stream update missing")}
	if w:=get("/projects","gzip;q=0","","phone"); w.Header().Get("Content-Encoding")!="" {t.Fatal("gzip explicitly declined")}
	if w:=get("/projects?transcript=none","gzip",etag,"desk");w.Code!=401{t.Fatal("conditional response bypassed authentication")}
	historyID:="33333333-3333-3333-3333-333333333333"
	g.commands[historyID]=&command{ID:historyID,Action:"inspect",Status:"accepted",History:[]message{{TS:2,Text:content}},Total:1}
	history:=get("/command?id="+historyID,"gzip","","phone")
	if history.Header().Get("Content-Encoding")!="gzip"{t.Fatal("history page was not compressed")}
	z,err:=gzip.NewReader(history.Body)
	if err!=nil{t.Fatal(err)}
	defer z.Close()
	var receipt command
	if err:=json.NewDecoder(z).Decode(&receipt);err!=nil||len(receipt.History)!=1||receipt.History[0].Text!=content{t.Fatal("compressed history page mismatch")}
	clock+=projectOfflineAfter+1
	offline:=get("/projects?transcript=none","gzip",etag,"phone")
	if offline.Code!=200||parse(offline)[0].State!="disconnected"{t.Fatal("conditional polling concealed disconnect")}
	t.Logf("representative repeated transcript: %d -> %d bytes; unchanged poll: 0 body bytes", rawSize,gzipSize)
}
