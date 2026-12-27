package main

import (
	"fmt"
	"net"
	"net/http"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

type relayRuntime struct {
	relay                *workstationRelay
	servers              []*http.Server
	done                 chan struct{}
	address, fingerprint string
	mu                   sync.Mutex
	err                  error
}

func managedRelay(dir string, c gatewayConfig, registry *registry) (*relayRuntime, error) {
	if e := c.validate(); e != nil {
		return nil, e
	}
	if c.Mode == "local" {
		return nil, fmt.Errorf("legacy local mode is available through the console only")
	}
	address := c.Listen
	var e error
	if c.Mode == "overlay" {
		_, port, _ := net.SplitHostPort(address)
		address, e = overlayListenAddress(port)
	} else if c.Mode == "lan" {
		address, e = lanListenAddress(address)
	}
	if e != nil {
		return nil, e
	}
	listener, e := net.Listen("tcp", address)
	if e != nil {
		return nil, e
	}
	cert, key, fp, e := certificate(dir)
	if e != nil {
		listener.Close()
		return nil, e
	}
	relay := newWorkstationRelay(c.MaxWorkstations, int64(c.Stall)*1000, int64(c.Grace)*1000)
	relay.registry = registry
	relay.tunnel = newTunnelHub(registry)
	relay.forward = newForwardHub(registry)
	rt := &relayRuntime{relay: relay, done: make(chan struct{}), address: listener.Addr().String(), fingerprint: fp}
	server := func(handler http.Handler) *http.Server {
		return &http.Server{Handler: handler, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 15 * time.Second, IdleTimeout: 30 * time.Second, MaxHeaderBytes: 8192}
	}
	main := server(relay)
	rt.servers = append(rt.servers, main)
	var local net.Listener
	if c.LocalExtensionPort != 0 {
		local, e = net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", c.LocalExtensionPort))
		if e != nil {
			listener.Close()
			return nil, e
		}
		rt.servers = append(rt.servers, server(localExtensionHandler(relay, relayMobileEndpoint(listener.Addr(), c.Advertised, c.Mode == "lan" || c.Mode == "overlay"))))
	}
	run := func(s *http.Server, l net.Listener) {
		if e := s.ServeTLS(l, cert, key); e != nil && e != http.ErrServerClosed {
			rt.mu.Lock()
			rt.err = e
			rt.mu.Unlock()
		}
	}
	go run(main, listener)
	if local != nil {
		go run(rt.servers[1], local)
	}
	go func() {
		timer := time.NewTicker(time.Second)
		defer timer.Stop()
		for {
			select {
			case <-rt.done:
				return
			case <-timer.C:
				relay.tunnel.enforce()
				relay.forward.enforce()
			}
		}
	}()
	return rt, nil
}
func (rt *relayRuntime) stop() {
	close(rt.done)
	rt.relay.tunnel.close()
	rt.relay.forward.close()
	for _, s := range rt.servers {
		s.Close()
	}
}
func (rt *relayRuntime) failure() error { rt.mu.Lock(); defer rt.mu.Unlock(); return rt.err }
func registryReport(reg *registry, rt *relayRuntime) string {
	d := reg.snapshot()
	var b strings.Builder
	fmt.Fprintf(&b, "ACCOUNTS: %d   |   BLACKLIST: %d   |   APPROVAL REQUIRED: %t\r\n\r\n", len(d.Accounts), len(d.Blacklist), d.RequireApproval)
	ids := make([]string, 0, len(d.Accounts))
	for id := range d.Accounts {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	for _, id := range ids {
		a := d.Accounts[id]
		status := "disabled / pending"
		if a.Enabled {
			status = "enabled"
		}
		fmt.Fprintf(&b, "%s  |  %s  |  %s  |  %s\r\n", id, a.Kind, safeLabel(a.Name), status)
        if a.Kind=="forward" {fmt.Fprintf(&b,"  Model: %s\r\n",safeLabel(a.Target))}
	}
	if len(d.Blacklist) > 0 {
		fmt.Fprintf(&b, "\r\nBlocked networks: %s\r\n", strings.Join(d.Blacklist, ", "))
	}
	if rt == nil {
		return b.String()
	}
	fmt.Fprintf(&b, "\r\nRELAY: %s\r\nTLS fingerprint: %s\r\n", rt.address, rt.fingerprint)
	if e := rt.failure(); e != nil {
		fmt.Fprintf(&b, "Listener error: %s\r\n", e)
	}
	r := rt.relay
	r.mu.Lock()
	type desk struct {
		g                *gateway
		id, ip, mobileIP string
		seen, mobile     int64
	}
	desks := []desk{}
	for _, x := range r.desktop {
		desks = append(desks, desk{x.g, x.machine, x.ip, x.mobileIP, x.lastSeen, x.mobileSeen})
	}
	r.mu.Unlock()
	sort.Slice(desks, func(i, j int) bool { return desks[i].id < desks[j].id })
	fmt.Fprintf(&b, "\r\nWORKSTATIONS: %d\r\n", len(desks))
	for _, x := range desks {
		state := "offline"
		if now()-x.seen < projectOfflineAfter {
			state = "online"
		}
		fmt.Fprintf(&b, "%s | %s | %s\r\n", x.id, state, x.ip)
		if x.mobile > 0 {
			fmt.Fprintf(&b, "  Mobile %s | last seen %s\r\n", x.mobileIP, time.UnixMilli(x.mobile).Format("15:04:05"))
		}
		x.g.mu.Lock()
		for _, p := range x.g.projects {
			fmt.Fprintf(&b, "  %s | %s | running=%t | queue=%d\r\n", safeLabel(p.Project), safeLabel(p.Phase), p.Running, p.Queued)
		}
		x.g.mu.Unlock()
	}
	t := r.tunnel
	t.mu.Lock()
	fmt.Fprintf(&b, "\r\nINFERENCE: %d active sessions\r\n", len(t.active))
	for id, slots := range t.waiting {
		fmt.Fprintf(&b, "  %s | %d ready host slots\r\n", id, len(slots))
	}
	for s := range t.active {
		fmt.Fprintf(&b, "  %s | %s → %s | %s | sent %d B | received %d B\r\n", s.id, s.clientIP, s.hostIP, time.Since(s.started).Round(time.Second), s.up.Load(), s.down.Load())
	}
	t.mu.Unlock()
	if r.forward!=nil {b.WriteString(r.forward.report())}
	return b.String()
}
func safeLabel(s string) string {
	s = strings.Map(func(r rune) rune {
		if r < 32 {
			return ' '
		}
		return r
	}, s)
	if len(s) > 160 {
		s = s[:160]
	}
	return s
}
func registryPath(dir string) string { return filepath.Join(dir, "gateway-registry.json") }
