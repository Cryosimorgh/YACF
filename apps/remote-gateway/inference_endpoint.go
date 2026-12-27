package main

import (
	"compress/gzip"
	"context"
	"crypto/subtle"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"path/filepath"
	"sync"
	"time"
)

const maxInferenceBody = 64 << 20

type endpointConfig struct {
	Relay, RelayFingerprint, Account, Token string
	HostFingerprint, EndToEndKey            string
	Target, Listen, LocalAPIKey             string
	ModelAPIKey, ClientToken                string
	Slots                                   int
}

func readEndpointConfig(file string) (endpointConfig, error) {
	var c endpointConfig
	b, e := os.ReadFile(file)
	if e != nil {
		return c, e
	}
	e = json.Unmarshal(b, &c)
	return c, e
}
func loopbackOrigin(value string) (*url.URL, error) {
	u, e := url.Parse(value)
	if e != nil || u.Scheme != "http" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || (u.Path != "" && u.Path != "/") {
		return nil, errors.New("model target must be a loopback HTTP origin")
	}
	ip := net.ParseIP(u.Hostname())
	if ip == nil || !ip.IsLoopback() || u.Port() == "" {
		return nil, errors.New("model target must be a literal loopback address with a port")
	}
	return u, nil
}
// Unlike legacy loopback clients, the administrator-configured connector may
// reach another machine on the model network. Only a fixed origin is allowed.
func hostModelOrigin(value string) (*url.URL, error) {
 u, err := url.Parse(value)
 if err != nil || (u.Scheme!="http" && u.Scheme!="https") || u.Hostname()=="" || u.User!=nil || u.RawQuery!="" || u.ForceQuery || u.Fragment!="" || (u.Path!="" && u.Path!="/") || u.RawPath!="" {
  return nil, errors.New("model target must be an HTTP(S) origin, optionally with /v1 in GUI")
 }
 return u,nil
}
func inferenceRoute(r *http.Request) bool {
	if r.URL.RawQuery != "" || r.URL.RawPath != "" {
		return false
	}
	if r.Method == "GET" && r.URL.Path == "/v1/models" {
		return true
	}
	return r.Method == "POST" && (r.URL.Path == "/v1/chat/completions" || r.URL.Path == "/v1/responses" || r.URL.Path == "/v1/embeddings")
}
func secretOK(req *http.Request, key string) bool {
	return key != "" && subtle.ConstantTimeCompare([]byte(req.Header.Get("Authorization")), []byte("Bearer "+key)) == 1
}
func inferenceHost(target *url.URL, e2e, apiKey string) http.Handler {
	p := httputil.NewSingleHostReverseProxy(target)
	p.Transport = &http.Transport{Proxy: nil, DialContext: (&net.Dialer{Timeout: 5 * time.Second}).DialContext, DisableCompression: true, ResponseHeaderTimeout: 5 * time.Minute}
	p.FlushInterval = -1
	original := p.Director
	p.Director = func(r *http.Request) {
		original(r)
		r.Host = target.Host
		r.Header.Del("Authorization")
		r.Header.Del("X-Forwarded-For")
		r.Header.Del("Forwarded")
		r.Header.Del("Cookie")
		if apiKey != "" {
			r.Header.Set("Authorization", "Bearer "+apiKey)
		}
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !secretOK(r, e2e) {
			problem(w, 403, "End-to-end client authentication failed")
			return
		}
		if !inferenceRoute(r) {
			problem(w, 403, "Inference route not permitted")
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, maxInferenceBody)
		if r.Header.Get("Content-Encoding") == "gzip" {
			gz, e := gzip.NewReader(r.Body)
			if e != nil {
				problem(w, 400, "Invalid gzip body")
				return
			}
			defer gz.Close()
			r.Body = http.MaxBytesReader(w, gz, maxInferenceBody)
			r.ContentLength = -1
			r.Header.Del("Content-Encoding")
			r.Header.Del("Content-Length")
		} else if r.Header.Get("Content-Encoding") != "" {
			problem(w, 415, "Unsupported content encoding")
			return
		}
		p.ServeHTTP(w, r)
	})
}

type singleListener struct {
	conn     net.Conn
	done     chan struct{}
	once     sync.Once
	accepted bool
}

func (l *singleListener) Accept() (net.Conn, error) {
	if !l.accepted {
		l.accepted = true
		return observingConn{l.conn, l}, nil
	}
	<-l.done
	return nil, net.ErrClosed
}
func (l *singleListener) Close() error {
	l.once.Do(func() { l.conn.Close(); close(l.done) })
	return nil
}
func (l *singleListener) Addr() net.Addr { return l.conn.LocalAddr() }

type observingConn struct {
	net.Conn
	l *singleListener
}

func (c observingConn) Close() error { return c.l.Close() }
func serveHostSlot(c net.Conn, cert tls.Certificate, handler http.Handler) {
	l := &singleListener{conn: tls.Server(c, &tls.Config{Certificates: []tls.Certificate{cert}, MinVersion: tls.VersionTLS12}), done: make(chan struct{})}
	srv := &http.Server{Handler: handler, ReadHeaderTimeout: 10 * time.Second, MaxHeaderBytes: 16384, IdleTimeout: 30 * time.Second}
	srv.SetKeepAlivesEnabled(false)
	_ = srv.Serve(l)
	l.Close()
}
func runTunnelHost(c endpointConfig, dir string) error {
	target, e := hostModelOrigin(c.Target)
	if e != nil {
		return e
	}
	if !localSecretPattern.MatchString(c.EndToEndKey) {
		return errors.New("host requires a separate 64-hex end-to-end key")
	}
	hostDir := filepath.Join(dir, "inference-host")
	if e = os.MkdirAll(hostDir, 0700); e != nil {
		return e
	}
	certFile, keyFile, fp, e := certificate(hostDir)
	if e != nil {
		return e
	}
	cert, e := tls.LoadX509KeyPair(certFile, keyFile)
	if e != nil {
		return e
	}
	if e = os.WriteFile(filepath.Join(hostDir, "fingerprint.txt"), []byte(fp+"\n"), 0600); e != nil {
		return e
	}
	// Client credentials are never registered with the relay by this host.
	// The optional client token is used only to export a private pairing file.
	if c.ClientToken != "" {
		if !localSecretPattern.MatchString(c.ClientToken) || c.ClientToken == c.Token {
			return errors.New("provide a distinct relay client token for pairing export")
		}
		pairing, err := json.MarshalIndent(struct {
			Relay, RelayFingerprint, Account, Token, HostFingerprint, EndToEndKey string
		}{c.Relay, c.RelayFingerprint, c.Account, c.ClientToken, fp, c.EndToEndKey}, "", "  ")
		if err != nil {
			return err
		}
		file := filepath.Join(hostDir, "client-pairing.json")
		if err = os.WriteFile(file, pairing, 0600); err != nil {
			return err
		}
		fmt.Println("Client pairing file:", file)
		access, err := clientAccessKey(c.Relay, c.RelayFingerprint, c.Account, c.ClientToken, fp, c.EndToEndKey)
		if err != nil { return err }
		if err = os.WriteFile(filepath.Join(hostDir, "client-access-key.txt"), []byte(access+"\n"), 0600); err != nil { return err }
	}
	fmt.Println("Model host fingerprint:", fp)
	fmt.Println("Host slots are outbound only. Keep the end-to-end key private.")
	slots := c.Slots
	if slots <= 0 {
		slots = 3
	}
	if slots > 4 {
		return errors.New("maximum four host slots")
	}
	handler := inferenceHost(target, c.EndToEndKey, c.ModelAPIKey)
	for i := 0; i < slots; i++ {
		go func() {
			for {
				conn, e := dialRelayTunnel(c.Relay, c.RelayFingerprint, c.Account, c.Token, "host")
				if e == nil {
					serveHostSlot(conn, cert, handler)
				}
				time.Sleep(time.Second)
			}
		}()
	}
	select {}
}
func clientProxy(c endpointConfig) (http.Handler, error) {
	if !localSecretPattern.MatchString(c.EndToEndKey) || c.LocalAPIKey == "" || len(c.HostFingerprint) != 64 {
		return nil, errors.New("client requires host fingerprint, end-to-end key and local API key")
	}
	transport := &http.Transport{Proxy: nil, DisableKeepAlives: true, DisableCompression: true, ForceAttemptHTTP2: false, ResponseHeaderTimeout: 5 * time.Minute,
		DialTLSContext: func(ctx context.Context, network, addr string) (net.Conn, error) {
			conn, e := dialRelayTunnelContext(ctx, c.Relay, c.RelayFingerprint, c.Account, c.Token, "client")
			if e != nil {
				return nil, e
			}
			encrypted := tls.Client(conn, pinnedTLS(c.HostFingerprint))
			handshakeCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
			defer cancel()
			if e = encrypted.HandshakeContext(handshakeCtx); e != nil {
				conn.Close()
				return nil, e
			}
			return encrypted, nil
		}}
	p := &httputil.ReverseProxy{Transport: transport, FlushInterval: -1, Director: func(r *http.Request) {
		r.URL.Scheme = "https"
		r.URL.Host = "private-model"
		r.Host = "private-model"
		r.Header.Set("Authorization", "Bearer "+c.EndToEndKey)
		r.Header.Del("Cookie")
		r.Header.Del("X-Forwarded-For")
		r.Header.Del("Forwarded")
	}}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !secretOK(r, c.LocalAPIKey) {
			problem(w, 401, "Local proxy authentication required")
			return
		}
		if !inferenceRoute(r) {
			problem(w, 403, "Inference route not permitted")
			return
		}
		if r.Header.Get("Content-Encoding") != "" {
			problem(w, 415, "Send an uncompressed request to the local proxy")
			return
		}
		if r.Method == "POST" {
			// Stream compressed bytes with bounded input; do not duplicate the entire project in memory.
			body := http.MaxBytesReader(w, r.Body, maxInferenceBody)
			reader, writer := io.Pipe()
			defer reader.Close()
			defer body.Close()
			go func() {
				gz := gzip.NewWriter(writer)
				_, e := io.Copy(gz, body)
				if closeErr := gz.Close(); e == nil {
					e = closeErr
				}
				writer.CloseWithError(e)
			}()
			r.Body = reader
			r.ContentLength = -1
			r.Header.Del("Content-Length")
			r.Header.Set("Content-Encoding", "gzip")
		}
		p.ServeHTTP(w, r)
	}), nil
}
func runTunnelClient(c endpointConfig) error {
	if c.Listen == "" {
		c.Listen = "127.0.0.1:8792"
	}
	host, _, e := net.SplitHostPort(c.Listen)
	if e != nil {
		return e
	}
	ip := net.ParseIP(host)
	if ip == nil || !ip.IsLoopback() {
		return errors.New("client proxy must bind to loopback")
	}
	handler, e := clientProxy(c)
	if e != nil {
		return e
	}
	listener, e := net.Listen("tcp", c.Listen)
	if e != nil {
		return e
	}
	fmt.Println("Private model API:", "http://"+listener.Addr().String()+"/v1")
	return (&http.Server{Handler: handler, ReadHeaderTimeout: 5 * time.Second, MaxHeaderBytes: 16384, IdleTimeout: 30 * time.Second}).Serve(listener)
}
