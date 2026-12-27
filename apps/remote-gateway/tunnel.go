package main

import (
	"bufio"
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"crypto/tls"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

type tunnelSlot struct {
	conn net.Conn
	ip   string
	done chan struct{}
 revision uint64
}
type tunnelSession struct {
	id, hostIP, clientIP string
	started              time.Time
 revision uint64
	host, client         net.Conn
	up, down             atomic.Int64
}
type tunnelHub struct {
	mu       sync.Mutex
	registry *registry
	waiting  map[string][]*tunnelSlot
	active   map[*tunnelSession]bool
	closed   bool
}

func newTunnelHub(r *registry) *tunnelHub {
	return &tunnelHub{registry: r, waiting: map[string][]*tunnelSlot{}, active: map[*tunnelSession]bool{}}
}
func (h *tunnelHub) close() {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.closed = true
	for _, slots := range h.waiting {
		for _, s := range slots {
			s.conn.Close()
			close(s.done)
		}
	}
	h.waiting = map[string][]*tunnelSlot{}
	for s := range h.active {
		s.host.Close()
		s.client.Close()
	}
}
func (h *tunnelHub) enforce() {
	h.mu.Lock()
	defer h.mu.Unlock()
	for id, slots := range h.waiting {
		remaining := slots[:0]
		for _, s := range slots {
			if !h.registry.current(id,s.revision) || h.registry.blocked(s.ip) {
				s.conn.Close()
				close(s.done)
			} else {
				remaining = append(remaining, s)
			}
		}
		if len(remaining) == 0 {
			delete(h.waiting, id)
		} else {
			h.waiting[id] = remaining
		}
	}
	for s := range h.active {
		if !h.registry.current(s.id,s.revision) || h.registry.blocked(s.hostIP) || h.registry.blocked(s.clientIP) {
			s.host.Close()
			s.client.Close()
		}
	}
}
func (h *tunnelHub) removeSlot(id string, s *tunnelSlot) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	slots := h.waiting[id]
	for i, v := range slots {
		if v == s {
			h.waiting[id] = append(slots[:i], slots[i+1:]...)
			if len(h.waiting[id]) == 0 {
				delete(h.waiting, id)
			}
			return true
		}
	}
	return false
}
func (h *tunnelHub) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	parts := strings.Split(strings.TrimPrefix(r.URL.Path, "/"), "/")
	if r.Method != "CONNECT" || len(parts) != 3 || parts[0] != "tunnel" || (parts[1] != "host" && parts[1] != "client") {
		problem(w, 404, "Unknown tunnel route")
		return
	}
	role, id := parts[1], parts[2]
	secret, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	if !ok || !h.registry.tunnelAuth(id, secret, role) || h.registry.blocked(r.RemoteAddr) {
		problem(w, 403, "Tunnel permission denied")
		return
	}
	hijacker, ok := w.(http.Hijacker)
	if !ok {
		problem(w, 400, "HTTP/1.1 CONNECT required")
		return
	}
	h.mu.Lock()
 revision, valid := h.registry.tunnelRevision(id,secret,role)
 if !valid {h.mu.Unlock();problem(w,403,"Tunnel permission denied");return}
	if h.closed {
		h.mu.Unlock()
		problem(w, 503, "Relay stopped")
		return
	}
	count := 0
	for s := range h.active {
		if s.id == id {
			count++
		}
	}
	if role == "host" {
		total := 0
		for _, v := range h.waiting {
			total += len(v)
		}
		if len(h.waiting[id]) >= 4 || total >= 512 {
			h.mu.Unlock()
			problem(w, 429, "Host slot limit")
			return
		}
		c, rw, e := hijacker.Hijack()
		if e != nil {
			h.mu.Unlock()
			return
		}
		if rw.Reader.Buffered() != 0 {
			c.Close()
			h.mu.Unlock()
			return
		}
		_ = c.SetDeadline(time.Time{})
		s := &tunnelSlot{conn: c, ip: peerIP(r.RemoteAddr), done: make(chan struct{}), revision:revision}
		h.waiting[id] = append(h.waiting[id], s)
		h.mu.Unlock()
		timer := time.NewTimer(25 * time.Second)
		defer timer.Stop()
		select {
		case <-s.done:
			return
		case <-timer.C:
			if h.removeSlot(id, s) {
				c.Close()
			}
			return
		}
	}
	slots := h.waiting[id]
 // A rotated/disabled host can never be attached to a newly authorized client.
 fresh:=slots[:0]
 for _,slot:=range slots {
  if slot.revision!=revision {slot.conn.Close();close(slot.done)} else {fresh=append(fresh,slot)}
 }
 slots=fresh
 if len(slots)==0{delete(h.waiting,id)}else{h.waiting[id]=slots}
 if count >= 4 || len(h.active) >= 128 {
		h.mu.Unlock()
		problem(w, 429, "Active tunnel limit")
		return
	}
	if len(slots) == 0 {
		h.mu.Unlock()
		problem(w, 503, "Model host offline or busy")
		return
	}
	s := slots[0]
	h.waiting[id] = slots[1:]
	if len(h.waiting[id]) == 0 {
		delete(h.waiting, id)
	}
	c, rw, e := hijacker.Hijack()
	if e != nil {
		s.conn.Close()
		close(s.done)
		h.mu.Unlock()
		return
	}
	if rw.Reader.Buffered() != 0 {
		c.Close()
		s.conn.Close()
		close(s.done)
		h.mu.Unlock()
		return
	}
	session := &tunnelSession{id: id, hostIP: s.ip, clientIP: peerIP(r.RemoteAddr), started: time.Now(), revision:revision, host: s.conn, client: c}
	h.active[session] = true
	close(s.done)
	h.mu.Unlock()
	defer func() { c.Close(); s.conn.Close(); h.mu.Lock(); delete(h.active, session); h.mu.Unlock() }()
	deadline := time.Now().Add(30 * time.Minute)
	_ = c.SetDeadline(deadline)
	_ = s.conn.SetDeadline(deadline)
	if _, e = io.WriteString(s.conn, "HTTP/1.1 200 Connection Established\r\n\r\n"); e != nil {
		return
	}
	if _, e = io.WriteString(c, "HTTP/1.1 200 Connection Established\r\n\r\n"); e != nil {
		return
	}
	finished := make(chan struct{}, 2)
	go func() { _, _ = io.Copy(tunnelCountWriter{s.conn, &session.up}, c); finished <- struct{}{} }()
	go func() { _, _ = io.Copy(tunnelCountWriter{c, &session.down}, s.conn); finished <- struct{}{} }()
	<-finished
	c.Close()
	s.conn.Close()
	<-finished
}

type tunnelCountWriter struct {
	io.Writer
	n *atomic.Int64
}

func (w tunnelCountWriter) Write(p []byte) (int, error) {
	n, e := w.Writer.Write(p)
	w.n.Add(int64(n))
	return n, e
}

func pinnedTLS(pin string) *tls.Config {
	return &tls.Config{MinVersion: tls.VersionTLS12, InsecureSkipVerify: true, VerifyConnection: func(cs tls.ConnectionState) error {
		if len(cs.PeerCertificates) == 0 {
			return errors.New("missing peer certificate")
		}
		cert := cs.PeerCertificates[0]
		now := time.Now()
		if now.Before(cert.NotBefore) || now.After(cert.NotAfter) {
			return errors.New("peer certificate expired or not yet valid")
		}
		hash := sha256.Sum256(cert.Raw)
		expected, e := hex.DecodeString(pin)
		if e != nil || subtle.ConstantTimeCompare(expected, hash[:]) != 1 {
			return errors.New("certificate fingerprint mismatch")
		}
		return nil
	}}
}

type bufferedTunnelConn struct {
	net.Conn
	r *bufio.Reader
}

func (c bufferedTunnelConn) Read(p []byte) (int, error) { return c.r.Read(p) }
func dialRelayTunnel(address, pin, id, secret, role string) (net.Conn, error) {
	return dialRelayTunnelContext(context.Background(), address, pin, id, secret, role)
}
func dialRelayTunnelContext(ctx context.Context, address, pin, id, secret, role string) (net.Conn, error) {
	u, e := url.Parse(address)
	if e != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || (u.Path != "" && u.Path != "/") {
		return nil, errors.New("relay must be an HTTPS origin")
	}
	if len(pin) != 64 || !localSecretPattern.MatchString(secret) || len(id) != 16 || !localSecretPattern.MatchString(id+strings.Repeat("0", 48)) {
		return nil, errors.New("invalid tunnel credential or fingerprint")
	}
	host := u.Host
	if u.Port() == "" {
		host = net.JoinHostPort(u.Hostname(), "443")
	}
	c, e := (&tls.Dialer{NetDialer: &net.Dialer{Timeout: 8 * time.Second}, Config: pinnedTLS(pin)}).DialContext(ctx, "tcp", host)
	if e != nil {
		return nil, e
	}
	stop := context.AfterFunc(ctx, func() { c.Close() })
	defer stop()
	_ = c.SetDeadline(time.Now().Add(35 * time.Second))
	if _, e = fmt.Fprintf(c, "CONNECT /tunnel/%s/%s HTTP/1.1\r\nHost: %s\r\nAuthorization: Bearer %s\r\n\r\n", role, id, u.Host, secret); e != nil {
		c.Close()
		return nil, e
	}
	r := bufio.NewReader(c)
	res, e := http.ReadResponse(r, &http.Request{Method: "CONNECT"})
	if e != nil {
		c.Close()
		return nil, e
	}
	if res.StatusCode != 200 {
		c.Close()
		return nil, fmt.Errorf("relay tunnel HTTP %d", res.StatusCode)
	}
	_ = c.SetDeadline(time.Time{})
	return bufferedTunnelConn{c, r}, nil
}
