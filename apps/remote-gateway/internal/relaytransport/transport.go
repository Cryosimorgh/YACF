// Shared authenticated CONNECT transport for the gateway and native agent.
package relaytransport

import (
	"bufio"
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"crypto/tls"
	"encoding/hex"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"
)

var secretPattern = regexp.MustCompile("^[a-f0-9]{64}$")

func PinnedTLS(pin string) *tls.Config {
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
func Dial(address, pin, id, secret, role string) (net.Conn, error) {
	return DialContext(context.Background(), address, pin, id, secret, role)
}
func DialContext(ctx context.Context, address, pin, id, secret, role string) (net.Conn, error) {
	if role != "host" && role != "client" {
		return nil, errors.New("invalid tunnel role")
	}
	u, e := url.Parse(address)
	if e != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || (u.Path != "" && u.Path != "/") {
		return nil, errors.New("relay must be an HTTPS origin")
	}
	if len(pin) != 64 || !secretPattern.MatchString(secret) || len(id) != 16 || !secretPattern.MatchString(id+strings.Repeat("0", 48)) {
		return nil, errors.New("invalid tunnel credential or fingerprint")
	}
	host := u.Host
	if u.Port() == "" {
		host = net.JoinHostPort(u.Hostname(), "443")
	}
	c, e := (&tls.Dialer{NetDialer: &net.Dialer{Timeout: 8 * time.Second}, Config: PinnedTLS(pin)}).DialContext(ctx, "tcp", host)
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
