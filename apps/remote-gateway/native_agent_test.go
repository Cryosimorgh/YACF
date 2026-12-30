package main

import (
	"context"
	"crypto/sha256"
	"crypto/tls"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"rimeforge-remote/internal/agent"
)

// The standalone calls the existing relay itself; no local HTTP proxy or model
// endpoint is configured in the client. The model only accepts host credentials.
func TestNativeAgentThroughRealRelay(t *testing.T) {
	reg, _ := newRegistry("")
	id, host, client, _ := reg.createTunnel("native")
	hub := newTunnelHub(reg)
	defer hub.close()
	relay := httptest.NewTLSServer(hub)
	defer relay.Close()
	hash := sha256.Sum256(relay.Certificate().Raw)
	pin := hex.EncodeToString(hash[:])
	model := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer model-only" || r.Header.Get("Content-Encoding") != "" {
			t.Error("model auth or gzip mismatch")
			http.Error(w, "denied", 403)
			return
		}
		if r.URL.Path == "/v1/models" {
			fmt.Fprint(w, `{"data":[{"id":"native-model"}]}`)
			return
		}
		var payload map[string]any
		if e := json.NewDecoder(r.Body).Decode(&payload); e != nil || payload["model"] != "native-model" {
			t.Error("bad request", e, payload)
		}
		w.Header().Set("Content-Type", "text/event-stream")
		fmt.Fprint(w, "data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"private\"}}]}\n\n")
		w.(http.Flusher).Flush()
		fmt.Fprint(w, "data: {\"choices\":[{\"delta\":{\"content\":\"through relay\"},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n")
	}))
	defer model.Close()
	target, _ := loopbackOrigin(model.URL)
	cf, kf, hostPin, e := certificate(t.TempDir())
	if e != nil {
		t.Fatal(e)
	}
	cert, e := tls.LoadX509KeyPair(cf, kf)
	if e != nil {
		t.Fatal(e)
	}
	key := strings.Repeat("a", 64)
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	for i := 0; i < 2; i++ {
		go func() {
			c, e := dialRelayTunnelContext(ctx, relay.URL, pin, id, host, "host")
			if e == nil {
				serveHostSlot(c, cert, inferenceHost(target, key, "model-only"))
			}
		}()
	}
	deadline := time.Now().Add(5 * time.Second)
	for {
		hub.mu.Lock()
		ready := len(hub.waiting[id]) == 2
		hub.mu.Unlock()
		if ready {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("host slots not ready")
		}
		time.Sleep(10 * time.Millisecond)
	}
	raw, _ := json.Marshal(map[string]string{"Relay": relay.URL, "Account": id, "Token": client, "RelayFingerprint": pin, "HostFingerprint": hostPin, "EndToEndKey": key})
	c, e := agent.NewClient(agent.Profile{BaseURL: relay.URL, Key: string(raw), Model: "native-model", Relay: true})
	if e != nil {
		t.Fatal(e)
	}
	ms, e := c.Models(ctx)
	if e != nil || len(ms) != 1 || ms[0] != "native-model" {
		t.Fatal(ms, e)
	}
	var reason strings.Builder
	reply, e := c.Complete(ctx, []agent.Message{{Role: "user", Content: "hello"}}, nil, nil, func(s string) error { reason.WriteString(s); return nil }, nil)
	if e != nil || reply.Content != "through relay" || reason.String() != "private" {
		t.Fatal(reply, reason.String(), e)
	}
}
