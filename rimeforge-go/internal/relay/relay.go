// Package relay implements a minimal WebSocket (RFC 6455) client, standard
// library only, that streams RimeForge session events to a relay server
// (e.g. ws://127.0.0.1:25463/hub) with automatic reconnection.
package relay

import (
	"bufio"
	"context"
	"crypto/rand"
	"crypto/sha1"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/url"
	"strings"
	"sync"
	"time"
)

// Status is the connection state of a relay client.
type Status int

const (
	Disconnected Status = iota
	Connecting
	Connected
)

func (s Status) String() string {
	switch s {
	case Connecting:
		return "connecting"
	case Connected:
		return "connected"
	default:
		return "disconnected"
	}
}

// Event is one relayed session event.
type Event struct {
	Type    string         `json:"type"`
	Session string         `json:"session,omitempty"`
	Data    map[string]any `json:"data,omitempty"`
	TS      int64         `json:"ts"`
}

// Client streams events to a relay server, reconnecting automatically.
type Client struct {
	url    string
	onStat func(Status)

	mu     sync.Mutex
	sendCh chan []byte
	closed bool

	connMu sync.Mutex
	conn   net.Conn
}

// Connect starts a relay client for url. It reconnects with backoff until
// Close is called. onStat (optional) is invoked on every status change.
func Connect(ctx context.Context, wsURL string, onStat func(Status)) (*Client, error) {
	if wsURL == "" {
		return nil, errors.New("relay: empty url")
	}
	if !strings.HasPrefix(wsURL, "ws://") && !strings.HasPrefix(wsURL, "wss://") {
		return nil, fmt.Errorf("relay: url must start with ws:// or wss://, got %q", wsURL)
	}
	c := &Client{url: wsURL, onStat: onStat, sendCh: make(chan []byte, 64)}
	go c.loop(ctx)
	return c, nil
}

// Send queues a relay event. Non-blocking: events are dropped when the
// buffer is full so a slow relay never stalls the agent.
func (c *Client) Send(evt Event) {
	if evt.TS == 0 {
		evt.TS = time.Now().UnixMilli()
	}
	b, err := json.Marshal(evt)
	if err != nil {
		return
	}
	select {
	case c.sendCh <- b:
	default:
	}
}

// Close stops the client.
func (c *Client) Close() {
	c.mu.Lock()
	c.closed = true
	c.mu.Unlock()
	c.connMu.Lock()
	if c.conn != nil {
		c.conn.Close()
	}
	c.connMu.Unlock()
	if c.onStat != nil {
		c.onStat(Disconnected)
	}
}

// loop reconnects until the context is done or Close is called.
func (c *Client) loop(ctx context.Context) {
	backoff := 500 * time.Millisecond
	for {
		c.mu.Lock()
		if c.closed {
			return
		}
		c.mu.Unlock()
		if c.onStat != nil {
			c.onStat(Connecting)
		}
		conn, err := c.handshake(ctx)
		if err != nil {
			select {
			case <-ctx.Done():
				return
			case <-time.After(backoff):
			}
			backoff = minDuration(backoff*2, 15*time.Second)
			continue
		}
		backoff = 500 * time.Millisecond
		c.connMu.Lock()
		c.conn = conn
		c.connMu.Unlock()
		if c.onStat != nil {
			c.onStat(Connected)
		}
		c.serve(conn, ctx)
		// Connection lost; loop to reconnect.
		c.connMu.Lock()
		if c.conn != nil {
			c.conn.Close()
			c.conn = nil
		}
		c.connMu.Unlock()
		if c.onStat != nil {
			c.onStat(Disconnected)
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(backoff):
		}
		backoff = minDuration(backoff*2, 15*time.Second)
	}
}

func minDuration(a, b time.Duration) time.Duration {
	if a < b {
		return a
	}
	return b
}

// handshake performs the WebSocket client upgrade and returns the raw conn.
func (c *Client) handshake(ctx context.Context) (net.Conn, error) {
	u, err := url.Parse(c.url)
	if err != nil {
		return nil, err
	}
	host := u.Host
	if _, _, herr := net.SplitHostPort(host); herr != nil {
		host = net.JoinHostPort(host, "80")
	}
	d := net.Dialer{Timeout: 5 * time.Second}
	conn, err := d.DialContext(ctx, "tcp", host)
	if err != nil {
		return nil, err
	}
	path := u.Path
	if path == "" {
		path = "/"
	}
	if u.RawQuery != "" {
		path += "?" + u.RawQuery
	}
	keyB := make([]byte, 16)
	if _, err := rand.Read(keyB); err != nil {
		conn.Close()
		return nil, err
	}
	key := base64.StdEncoding.EncodeToString(keyB)
	req := "GET " + path + " HTTP/1.1\r\n" +
		"Host: " + u.Host + "\r\n" +
		"Upgrade: websocket\r\n" +
		"Connection: Upgrade\r\n" +
		"Sec-WebSocket-Key: " + key + "\r\n" +
		"Sec-WebSocket-Version: 13\r\n" +
		"\r\n"
	if _, err := conn.Write([]byte(req)); err != nil {
		conn.Close()
		return nil, err
	}
	br := bufio.NewReader(conn)
	resp, err := readHandshake(br)
	if err != nil {
		conn.Close()
		return nil, err
	}
	if !strings.HasPrefix(resp.Status, "101") {
		conn.Close()
		return nil, fmt.Errorf("relay: unexpected handshake status %s", resp.Status)
	}
	// Verify the accept key.
	h := sha1.New()
	h.Write([]byte(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"))
	want := base64.StdEncoding.EncodeToString(h.Sum(nil))
	if got := resp.Headers["sec-websocket-accept"]; got != want {
		conn.Close()
		return nil, fmt.Errorf("relay: bad accept key %q", got)
	}
	return conn, nil
}

// serve runs the read pump and write pump on conn until it fails.
func (c *Client) serve(conn net.Conn, ctx context.Context) {
	// Write pump: frames outgoing events as masked text frames.
	go func() {
		for {
			select {
			case b := <-c.sendCh:
				if writeFrame(conn, opText, b) != nil {
					return
				}
			case <-ctx.Done():
				return
			}
		}
	}()
	// Read pump: process server frames (unmasked).
	rr := bufio.NewReader(conn)
	for {
		op, payload, err := readFrame(rr)
		if err != nil {
			return
		}
		switch op {
		case opPong:
		case opClose:
			_ = writeFrame(conn, opClose, nil)
			return
		case opPing:
			_ = writeFrame(conn, opPong, payload)
		}
	}
}

// --- minimal RFC 6455 framing (client masks its own frames) ---

const (
	opText  byte = 1
	opClose byte = 8
	opPing  byte = 9
	opPong  byte = 10
)

func writeFrame(conn net.Conn, op byte, payload []byte) error {
	// Client-to-server frames must be masked.
	mask := make([]byte, 4)
	if _, err := rand.Read(mask); err != nil {
		return err
	}
	var header []byte
	header = append(header, 0x80|op) // FIN + opcode
	n := len(payload)
	switch {
	case n < 126:
		header = append(header, byte(n)|0x80)
	case n < 65536:
		header = append(header, 126|0x80)
		ext := make([]byte, 2)
		binary.BigEndian.PutUint16(ext, uint16(n))
		header = append(header, ext...)
	default:
		header = append(header, 127|0x80)
		ext := make([]byte, 8)
		binary.BigEndian.PutUint64(ext, uint64(n))
		header = append(header, ext...)
	}
	header = append(header, mask...)
	frame := make([]byte, 0, len(header)+n)
	frame = append(frame, header...)
	for i, b := range payload {
		frame = append(frame, b^mask[i%4])
	}
	_, err := conn.Write(frame)
	return err
}

func readFrame(r *bufio.Reader) (byte, []byte, error) {
	b0, err := r.ReadByte()
	if err != nil {
		return 0, nil, err
	}
	b1, err := r.ReadByte()
	if err != nil {
		return 0, nil, err
	}
	masked := b1&0x80 != 0
	n := int(b1 & 0x7f)
	switch n {
	case 126:
		b := make([]byte, 2)
		if _, err := readFull(r, b); err != nil {
			return 0, nil, err
		}
		n = int(binary.BigEndian.Uint16(b))
	case 127:
		b := make([]byte, 8)
		if _, err := readFull(r, b); err != nil {
			return 0, nil, err
		}
		n = int(binary.BigEndian.Uint64(b))
	}
	var mask [4]byte
	if masked {
		if _, err := readFull(r, mask[:]); err != nil {
			return 0, nil, err
		}
	}
	payload := make([]byte, n)
	if _, err := readFull(r, payload); err != nil {
		return 0, nil, err
	}
	if masked {
		for i := range payload {
			payload[i] ^= mask[i%4]
		}
	}
	return b0 & 0x0f, payload, nil
}

func readFull(r *bufio.Reader, buf []byte) (int, error) {
	off := 0
	for off < len(buf) {
		n, err := r.Read(buf[off:])
		off += n
		if err != nil {
			return off, err
		}
	}
	return off, nil
}

// httpResp is a parsed handshake response.
type httpResp struct {
	Status  string
	Headers map[string]string
}

func readHandshake(r *bufio.Reader) (*httpResp, error) {
	line, err := r.ReadString('\n')
	if err != nil {
		return nil, err
	}
	status := strings.TrimSpace(strings.TrimPrefix(line, "HTTP/1.1"))
	hdrs := map[string]string{}
	for {
		l, err := r.ReadString('\n')
		if err != nil {
			break
		}
		if l == "\r\n" || l == "\n" {
			break
		}
		if i := strings.Index(l, ":"); i > 0 {
			k := strings.ToLower(strings.TrimSpace(l[:i]))
			hdrs[k] = strings.TrimSpace(l[i+1:])
		}
	}
	if status == "" {
		return nil, errors.New("empty handshake response")
	}
	return &httpResp{Status: status, Headers: hdrs}, nil
}
