package main

import (
	"context"
	"crypto/tls"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

const hostInvitePrefix = "rf-host1."
const accessKeyPrefix = "rf-access1."

type hostInvitation struct {
	Relay, RelayFingerprint, Account, HostToken, ClientToken string
}

type hostSetup struct {
	Invitation hostInvitation
	Target, ModelAPIKey, EndToEndKey string
	Slots int
}

func encodeSetupKey(prefix string, value any) (string, error) {
	raw, err := json.Marshal(value)
	if err != nil { return "", err }
	return prefix + base64.RawURLEncoding.EncodeToString(raw), nil
}

func relaySetupOrigin(raw string) (string, error) {
	raw = strings.TrimSpace(raw)
	if !strings.Contains(raw, "://") { raw = "https://" + raw }
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || (u.Path != "" && u.Path != "/") {
		return "", errors.New("enter a valid HTTPS relay address")
	}
	return "https://" + u.Host, nil
}

func (i hostInvitation) validate() error {
	if _, err := relaySetupOrigin(i.Relay); err != nil { return err }
	if len(i.Account) != 16 || !localSecretPattern.MatchString(i.Account+strings.Repeat("0",48)) ||
		!localSecretPattern.MatchString(i.RelayFingerprint) || !localSecretPattern.MatchString(i.HostToken) ||
		!localSecretPattern.MatchString(i.ClientToken) || i.HostToken == i.ClientToken {
		return errors.New("invalid host invitation; create a new invitation in relay administration")
	}
	return nil
}

func parseHostInvitation(key string) (hostInvitation, error) {
	var i hostInvitation
	key = strings.TrimSpace(key)
	if !strings.HasPrefix(key, hostInvitePrefix) || len(key) > 4096 { return i, errors.New("paste the host invitation from relay administration") }
	raw, err := base64.RawURLEncoding.DecodeString(strings.TrimPrefix(key, hostInvitePrefix))
	if err != nil || json.Unmarshal(raw, &i) != nil { return i, errors.New("invalid host invitation") }
	if err = i.validate(); err != nil { return i, err }
	i.Relay, _ = relaySetupOrigin(i.Relay)
	return i, nil
}

func clientAccessKey(relay, relayPin, account, token, hostPin, e2e string) (string, error) {
	origin, err := relaySetupOrigin(relay)
	if err != nil { return "", err }
	return encodeSetupKey(accessKeyPrefix, struct {
		Relay, RelayFingerprint, Account, Token, HostFingerprint, EndToEndKey string
	}{origin, relayPin, account, token, hostPin, e2e})
}

// Accept the usual OpenAI-compatible localhost address, with or without /v1.
func normalizeHostTarget(raw string) (string, error) {
	raw = strings.TrimSpace(raw)
	if !strings.Contains(raw, "://") { raw = "http://" + raw }
	u, err := url.Parse(raw)
	if err != nil { return "", errors.New("invalid local model address") }
	if u.Path == "/v1" || u.Path == "/v1/" { u.Path = "" }
	if strings.EqualFold(u.Hostname(), "localhost") { u.Host = net.JoinHostPort("127.0.0.1", u.Port()) }
	target, err := loopbackOrigin(u.String())
	if err != nil { return "", err }
	return strings.TrimRight(target.String(), "/"), nil
}

func makeHostSetup(invite, target, apiKey string, slots int, previous hostSetup) (hostSetup, error) {
	i, err := parseHostInvitation(invite)
	if err != nil { return hostSetup{}, err }
	target, err = normalizeHostTarget(target)
	if err != nil { return hostSetup{}, err }
	if slots < 1 || slots > 4 { return hostSetup{}, errors.New("concurrent requests must be from 1 to 4") }
	key := previous.EndToEndKey
	if previous.Invitation != i || !localSecretPattern.MatchString(key) {
		key, err = randomSecret()
		if err != nil { return hostSetup{}, err }
	}
	return hostSetup{Invitation:i, Target:target, ModelAPIKey:apiKey, EndToEndKey:key, Slots:slots}, nil
}

func readHostSetup(dir string) (hostSetup, error) {
	var setup hostSetup
	data, err := os.ReadFile(filepath.Join(dir,"inference-host","gui-settings.json"))
	if os.IsNotExist(err) { return setup, nil }
	if err != nil { return setup, err }
	err = json.Unmarshal(data, &setup)
	return setup, err
}

func saveHostSetup(dir string, setup hostSetup) error {
	path := filepath.Join(dir,"inference-host")
	if err := os.MkdirAll(path,0700); err != nil { return err }
	raw, err := json.Marshal(setup)
	if err != nil { return err }
	f, err := os.CreateTemp(path,"host-*.tmp")
	if err != nil { return err }
	defer os.Remove(f.Name())
	if _, err = f.Write(raw); err != nil { f.Close(); return err }
	if err = f.Close(); err != nil { return err }
	return os.Rename(f.Name(),filepath.Join(path,"gui-settings.json"))
}

type managedInferenceHost struct {
	cancel context.CancelFunc
	done chan struct{}
	mu sync.Mutex
	active int
	lastError string
}

func (h *managedInferenceHost) status() string {
	h.mu.Lock(); defer h.mu.Unlock()
	if h.active > 0 { return fmt.Sprintf("Running — %d active inference connection(s)",h.active) }
	if h.lastError != "" { return "Reconnecting: " + h.lastError }
	return "Running — waiting for inference requests"
}
func (h *managedInferenceHost) stop() { h.cancel(); <-h.done }

func startInferenceHost(setup hostSetup, dir, connectAddress string) (*managedInferenceHost, string, error) {
	i := setup.Invitation
	if err := i.validate(); err != nil { return nil,"",err }
	target, err := loopbackOrigin(setup.Target)
	if err != nil { return nil,"",err }
	if !localSecretPattern.MatchString(setup.EndToEndKey) || setup.Slots < 1 || setup.Slots > 4 { return nil,"",errors.New("invalid host settings") }
	hostDir := filepath.Join(dir,"inference-host")
	if err = os.MkdirAll(hostDir,0700); err != nil { return nil,"",err }
	certFile,keyFile,pin,err := certificate(hostDir)
	if err != nil { return nil,"",err }
	cert,err := tls.LoadX509KeyPair(certFile,keyFile)
	if err != nil { return nil,"",err }
	access,err := clientAccessKey(i.Relay,i.RelayFingerprint,i.Account,i.ClientToken,pin,setup.EndToEndKey)
	if err != nil { return nil,"",err }
	if err = saveHostSetup(dir,setup); err != nil { return nil,"",err }
	if connectAddress == "" { connectAddress = i.Relay }
	ctx,cancel := context.WithCancel(context.Background())
	h := &managedInferenceHost{cancel:cancel, done:make(chan struct{})}
	handler := inferenceHost(target,setup.EndToEndKey,setup.ModelAPIKey)
	var wg sync.WaitGroup
	for n:=0;n<setup.Slots;n++ {
		wg.Add(1)
		go func(){
			defer wg.Done()
			for ctx.Err()==nil {
				conn,e := dialRelayTunnelContext(ctx,connectAddress,i.RelayFingerprint,i.Account,i.HostToken,"host")
				if e==nil {
					h.mu.Lock();h.active++;h.lastError="";h.mu.Unlock()
					stop := context.AfterFunc(ctx,func(){conn.Close()})
					serveHostSlot(conn,cert,handler)
					stop()
					h.mu.Lock();h.active--;h.mu.Unlock()
				} else if ctx.Err()==nil {
					// A waiting host slot is refreshed periodically by the relay.
					// Leave the secure credential out of any display or log.
					h.mu.Lock();h.lastError="relay unavailable or awaiting reconnection";h.mu.Unlock()
				}
				select { case <-ctx.Done(): return; case <-time.After(time.Second): }
			}
		}()
	}
	go func(){wg.Wait();close(h.done)}()
	return h,access,nil
}

// Probe only the local model server; never send credentials to a redirect.
func checkHostModel(setup hostSetup) error {
	target,err:=loopbackOrigin(setup.Target)
	if err!=nil{return err}
	req,err:=http.NewRequest("GET",strings.TrimRight(target.String(),"/")+"/v1/models",nil)
	if err!=nil{return err}
	if setup.ModelAPIKey!=""{req.Header.Set("Authorization","Bearer "+setup.ModelAPIKey)}
	client:=&http.Client{Timeout:5*time.Second,Transport:&http.Transport{Proxy:nil},CheckRedirect:func(*http.Request,[]*http.Request)error{return http.ErrUseLastResponse}}
	res,err:=client.Do(req)
	if err!=nil{return errors.New("local model server is not reachable")}
	defer res.Body.Close()
	if res.StatusCode!=200{return fmt.Errorf("local model server returned HTTP %d",res.StatusCode)}
	return nil
}
