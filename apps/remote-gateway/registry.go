package main

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

type registryAccount struct {
	ID         string
	Name       string
	Kind       string // workstation, tunnel or forward
	Target string `json:",omitempty"`
	ModelAPIKey string `json:",omitempty"`
	HostHash   string
	ClientHash string
	Enabled    bool
	Created    int64
 Revision uint64 `json:",omitempty"`
}
type registryData struct {
	RequireApproval bool
	Accounts        map[string]registryAccount
	Blacklist       []string
 DeletedWorkstations map[string]bool `json:",omitempty"`
}
type registry struct {
	mu   sync.Mutex
	file string
	data registryData
}

func digestSecret(s string) string { h := sha256.Sum256([]byte(s)); return hex.EncodeToString(h[:]) }
func randomSecret() (string, error) {
	b := make([]byte, 32)
	_, e := rand.Read(b)
	return hex.EncodeToString(b), e
}
func newRegistry(file string) (*registry, error) {
	r := &registry{file: file, data: registryData{Accounts: map[string]registryAccount{}}}
	if file == "" {
		return r, nil
	}
	b, e := os.ReadFile(file)
	if os.IsNotExist(e) {
		return r, nil
	}
	if e != nil {
		return nil, e
	}
	if e = json.Unmarshal(b, &r.data); e != nil {
		return nil, e
	}
	if r.data.Accounts == nil {
		r.data.Accounts = map[string]registryAccount{}
	}
	return r, nil
}
func (r *registry) saveLocked() error {
	if r.file == "" {
		return nil
	}
	if e := os.MkdirAll(filepath.Dir(r.file), 0700); e != nil {
		return e
	}
	f, e := os.CreateTemp(filepath.Dir(r.file), "registry-*.tmp")
	if e != nil {
		return e
	}
	defer os.Remove(f.Name())
	if e = json.NewEncoder(f).Encode(r.data); e != nil {
		f.Close()
		return e
	}
	if e = f.Sync(); e != nil {
		f.Close()
		return e
	}
	if e = f.Close(); e != nil {
		return e
	}
	return os.Rename(f.Name(), r.file)
}
func (r *registry) snapshot() registryData {
	r.mu.Lock()
	defer r.mu.Unlock()
	d := registryData{RequireApproval: r.data.RequireApproval, Blacklist: append([]string(nil), r.data.Blacklist...), Accounts: map[string]registryAccount{}}
	for k, v := range r.data.Accounts {
		d.Accounts[k] = v
	}
	return d
}
func (r *registry) desktop(machine, credential string) (bool, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.data.DeletedWorkstations[machine] { return false,nil }
 key := digestSecret(credential)
	if a, ok := r.data.Accounts[machine]; ok {
		return a.Kind == "workstation" && a.Enabled && a.HostHash == key, nil
	}
	for _, a := range r.data.Accounts {
		if a.Kind == "workstation" && a.HostHash == key {
			return false, nil
		}
	}
	if len(r.data.Accounts) >= 4096 {
		return false, errors.New("registry limit reached")
	}
	a := registryAccount{ID: machine, Name: machine, Kind: "workstation", HostHash: key, Enabled: !r.data.RequireApproval, Created: time.Now().Unix()}
	r.data.Accounts[machine] = a
	if e := r.saveLocked(); e != nil {
		delete(r.data.Accounts, machine)
		return false, e
	}
	return a.Enabled, nil
}
func (r *registry) allowed(id string) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	a, ok := r.data.Accounts[id]
	return ok && a.Enabled
}
func (r *registry) setEnabled(id string, on bool) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	a, ok := r.data.Accounts[id]
	if !ok {
		return errors.New("unknown account")
	}
	old := a
	if a.Enabled != on {a.Revision++}
 a.Enabled = on
	r.data.Accounts[id] = a
	if e := r.saveLocked(); e != nil {
		r.data.Accounts[id] = old
		return e
	}
	return nil
}
func (r *registry) requireApproval(on bool) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	old := r.data.RequireApproval
	r.data.RequireApproval = on
	if e := r.saveLocked(); e != nil {
		r.data.RequireApproval = old
		return e
	}
	return nil
}
func (r *registry) createTunnel(name string) (id, host, client string, err error) {
	name = strings.TrimSpace(name)
	if name == "" || len(name) > 80 {
		return "", "", "", errors.New("enter an account name (1–80 characters)")
	}
	id, e := randomSecret()
	if e != nil {
		return "", "", "", e
	}
	id = id[:16]
	host, e = randomSecret()
	if e != nil {
		return "", "", "", e
	}
	client, e = randomSecret()
	if e != nil {
		return "", "", "", e
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if len(r.data.Accounts) >= 4096 {
		return "", "", "", errors.New("registry limit reached")
	}
	r.data.Accounts[id] = registryAccount{ID: id, Name: name, Kind: "tunnel", Enabled: true, HostHash: digestSecret(host), ClientHash: digestSecret(client), Created: time.Now().Unix()}
	if e = r.saveLocked(); e != nil {
		delete(r.data.Accounts, id)
		return "", "", "", e
	}
	return id, host, client, nil
}
func (r *registry) tunnelAuth(id, secret, role string) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	a, ok := r.data.Accounts[id]
	if !ok || !a.Enabled || a.Kind != "tunnel" || !localSecretPattern.MatchString(secret) {
		return false
	}
	expected := a.ClientHash
	if role == "host" {
		expected = a.HostHash
	}
	return subtle.ConstantTimeCompare([]byte(digestSecret(secret)), []byte(expected)) == 1
}
func peerIP(addr string) string {
	h, _, e := net.SplitHostPort(addr)
	if e != nil {
		return addr
	}
	return h
}
func (r *registry) blocked(addr string) bool {
	ip := net.ParseIP(peerIP(addr))
	if ip == nil {
		return false
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, s := range r.data.Blacklist {
		_, n, e := net.ParseCIDR(s)
		if e == nil && n.Contains(ip) {
			return true
		}
	}
	return false
}
func (r *registry) blacklist(value string, add bool) error {
	value = strings.TrimSpace(value)
	if ip := net.ParseIP(value); ip != nil {
		bits := 128
		if ip.To4() != nil {
			bits = 32
		}
		value = fmt.Sprintf("%s/%d", ip, bits)
	}
	_, n, e := net.ParseCIDR(value)
	if e != nil {
		return errors.New("enter an IP address or CIDR")
	}
	value = n.String()
	r.mu.Lock()
	defer r.mu.Unlock()
	old := append([]string(nil), r.data.Blacklist...)
	list := []string{}
	for _, v := range old {
		if v != value {
			list = append(list, v)
		}
	}
	if add {
		if len(list) >= 1024 {
			return errors.New("blacklist limit reached")
		}
		list = append(list, value)
	}
	sort.Strings(list)
	r.data.Blacklist = list
	if e = r.saveLocked(); e != nil {
		r.data.Blacklist = old
		return e
	}
	return nil
}
