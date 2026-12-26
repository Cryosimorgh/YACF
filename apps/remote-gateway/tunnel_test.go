package main

import (
	"bytes"
	"crypto/sha256"
	"crypto/tls"
	"encoding/hex"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestRegistryPersistenceAndRevocation(t *testing.T) {
	file := filepath.Join(t.TempDir(), "registry.json")
	r, e := newRegistry(file)
	if e != nil {
		t.Fatal(e)
	}
	if e = r.requireApproval(true); e != nil {
		t.Fatal(e)
	}
	machine := "11111111-1111-1111-1111-111111111111"
	desktop := desktopPrefix + strings.Repeat("a", 64)
	if ok, e := r.desktop(machine, desktop); e != nil || ok {
		t.Fatal("new registration should be pending", e)
	}
	if e = r.setEnabled(machine, true); e != nil {
		t.Fatal(e)
	}
	if ok, e := r.desktop(machine, desktop); e != nil || !ok {
		t.Fatal("approved account rejected", e)
	}
	id, host, client, e := r.createTunnel("home")
	if e != nil {
		t.Fatal(e)
	}
	if e = r.blacklist("192.0.2.0/24", true); e != nil {
		t.Fatal(e)
	}
	raw, _ := os.ReadFile(file)
	for _, secret := range []string{desktop, host, client} {
		if bytes.Contains(raw, []byte(secret)) {
			t.Fatal("stored raw credential")
		}
	}
	r, e = newRegistry(file)
	if e != nil {
		t.Fatal(e)
	}
	if !r.blocked("192.0.2.3:123") || r.blocked("192.0.3.3:123") {
		t.Fatal("CIDR mismatch")
	}
	if !r.tunnelAuth(id, host, "host") || r.tunnelAuth(id, host, "client") || !r.tunnelAuth(id, client, "client") {
		t.Fatal("role isolation failed")
	}
	if e = r.setEnabled(id, false); e != nil || r.tunnelAuth(id, client, "client") {
		t.Fatal("revocation failed")
	}
	relay := newWorkstationRelay(8, 120000, 90000)
	relay.registry = r
	req(t, relay, "POST", "/desktop/register", desktop, fmt.Sprintf(`{"workstationId":%q}`, machine), 403)
	if e = r.blacklist("192.0.2.0/24", false); e != nil {
		t.Fatal(e)
	}
	req(t, relay, "POST", "/desktop/register", desktop, fmt.Sprintf(`{"workstationId":%q}`, machine), 200)
	if e = r.setEnabled(machine, false); e != nil {
		t.Fatal(e)
	}
	req(t, relay, "GET", "/projects", workstationMobileToken(strings.Repeat("a", 64)), "", 403)
	req(t, relay, "POST", "/desktop/register", desktop, fmt.Sprintf(`{"workstationId":%q}`, machine), 403)
}
func TestEndToEndInference(t *testing.T) {
	reg, _ := newRegistry("")
	id, host, client, _ := reg.createTunnel("test")
	hub := newTunnelHub(reg)
	defer hub.close()
	relay := httptest.NewTLSServer(hub)
	defer relay.Close()
	hash := sha256.Sum256(relay.Certificate().Raw)
	pin := hex.EncodeToString(hash[:])
	model := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/chat/completions" || r.Header.Get("Authorization") != "Bearer model-key" {
			t.Error("unexpected model request")
		}
		if r.Header.Get("Content-Encoding") != "" {
			t.Error("model got compressed input")
		}
		b, e := io.ReadAll(r.Body)
		if e != nil || string(b) != `{"model":"local","messages":[{"role":"user","content":"hello"}],"stream":true}` {
			t.Errorf("bad model body %s %v", b, e)
		}
		w.Header().Set("Content-Type", "text/event-stream")
		fmt.Fprint(w, "data: first\n\n")
		w.(http.Flusher).Flush()
		time.Sleep(20 * time.Millisecond)
		fmt.Fprint(w, "data: [DONE]\n\n")
	}))
	defer model.Close()
	target, e := loopbackOrigin(model.URL)
	if e != nil {
		t.Fatal(e)
	}
	cf, kf, hostPin, e := certificate(t.TempDir())
	if e != nil {
		t.Fatal(e)
	}
	cert, e := tls.LoadX509KeyPair(cf, kf)
	if e != nil {
		t.Fatal(e)
	}
	key := strings.Repeat("b", 64)
	finished := make(chan error, 1)
	go func() {
		c, e := dialRelayTunnel(relay.URL, pin, id, host, "host")
		if e == nil {
			serveHostSlot(c, cert, inferenceHost(target, key, "model-key"))
		}
		finished <- e
	}()
	deadline := time.Now().Add(time.Second * 3)
	for {
		hub.mu.Lock()
		ready := len(hub.waiting[id]) > 0
		hub.mu.Unlock()
		if ready {
			break
		}
		if time.Now().After(deadline) {
			select {
			case e := <-finished:
				t.Fatal(e)
			default:
				t.Fatal("host slot not ready")
			}
		}
		time.Sleep(10 * time.Millisecond)
	}
	proxy, e := clientProxy(endpointConfig{Relay: relay.URL, RelayFingerprint: pin, Account: id, Token: client, HostFingerprint: hostPin, EndToEndKey: key, LocalAPIKey: "local-key"})
	if e != nil {
		t.Fatal(e)
	}
	local := httptest.NewServer(proxy)
	defer local.Close()
	r, _ := http.NewRequest("POST", local.URL+"/v1/chat/completions", strings.NewReader(`{"model":"local","messages":[{"role":"user","content":"hello"}],"stream":true}`))
	r.Header.Set("Authorization", "Bearer local-key")
	res, e := (&http.Client{Timeout: 5 * time.Second}).Do(r)
	if e != nil {
		t.Fatal(e)
	}
	body, e := io.ReadAll(res.Body)
	res.Body.Close()
	if e != nil || res.StatusCode != 200 || string(body) != "data: first\n\ndata: [DONE]\n\n" {
		t.Fatalf("response %d: %s %v", res.StatusCode, body, e)
	}
	select {
	case e := <-finished:
		if e != nil {
			t.Fatal(e)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("host connection not released")
	}
	if _, e = dialRelayTunnel(relay.URL, pin, id, host, "client"); e == nil {
		t.Fatal("host token accepted as client")
	}
	if _, e = loopbackOrigin("http://192.0.2.1:8000"); e == nil {
		t.Fatal("non-loopback target accepted")
	}
}
