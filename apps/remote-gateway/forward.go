package main

import (
 "compress/gzip"
 "context"
 "crypto/subtle"
 "errors"
 "fmt"
 "net"
 "net/http"
 "net/http/httputil"
 "net/url"
 "strings"
 "sync"
 "time"
)

const forwardPrefix = "rf-forward1."

// Target is set exclusively through local administration, never by a client.
func forwardTarget(raw string) (*url.URL, error) {
 raw = strings.TrimSpace(raw)
 if !strings.Contains(raw, "://") { raw = "http://" + raw }
 u, err := url.Parse(raw)
 if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.ForceQuery || u.Fragment != "" || u.RawPath != "" {
  return nil, errors.New("enter an HTTP(S) model API base URL without credentials, query or fragment")
 }
 u.Path = strings.TrimRight(u.Path, "/")
 if u.Path == "" { u.Path = "/v1" }
 return u, nil
}

func (r *registry) createForward(name, target, apiKey, pin string) (string, string, error) {
 name = strings.TrimSpace(name)
 u, err := forwardTarget(target)
 if err != nil { return "", "", err }
 if name == "" || len(name) > 80 || !localSecretPattern.MatchString(pin) || strings.ContainsAny(apiKey, "\r\n") {
  return "", "", errors.New("invalid account name, model key or relay certificate")
 }
 id, err := randomSecret()
 if err != nil { return "", "", err }
 id = id[:16]
 token, err := randomSecret()
 if err != nil { return "", "", err }
 key := forwardPrefix + pin + "." + id + "." + token
 r.mu.Lock()
 defer r.mu.Unlock()
 if len(r.data.Accounts) >= 4096 { return "", "", errors.New("registry limit reached") }
 r.data.Accounts[id] = registryAccount{ID:id, Name:name, Kind:"forward", Enabled:true, ClientHash:digestSecret(key), Target:u.String(), ModelAPIKey:apiKey, Created:time.Now().Unix()}
 if err = r.saveLocked(); err != nil { delete(r.data.Accounts,id); return "", "", err }
 return id,key,nil
}

func (r *registry) forwardAuth(key string) (registryAccount, bool) {
 parts := strings.Split(strings.TrimPrefix(key,forwardPrefix),".")
 if !strings.HasPrefix(key,forwardPrefix) || len(parts)!=3 || !localSecretPattern.MatchString(parts[0]) || len(parts[1])!=16 || !localSecretPattern.MatchString(parts[2]) { return registryAccount{},false }
 r.mu.Lock()
 defer r.mu.Unlock()
 a,ok := r.data.Accounts[parts[1]]
 return a, ok && a.Kind=="forward" && a.Enabled && subtle.ConstantTimeCompare([]byte(a.ClientHash),[]byte(digestSecret(key)))==1
}

type forwardSession struct { id, ip, route string; started time.Time; revision uint64 }
type forwardHub struct {
 mu sync.Mutex
 active map[*forwardSession]context.CancelFunc
 transport *http.Transport
 registry *registry
}
func newForwardHub(r *registry) *forwardHub {
 return &forwardHub{registry:r,active:map[*forwardSession]context.CancelFunc{},transport:&http.Transport{Proxy:nil,DialContext:(&net.Dialer{Timeout:5*time.Second}).DialContext, TLSHandshakeTimeout:10*time.Second, ResponseHeaderTimeout:5*time.Minute, DisableCompression:true, MaxIdleConns:64, IdleConnTimeout:30*time.Second}}
}
func (h *forwardHub) enforce() {
 h.mu.Lock(); defer h.mu.Unlock()
 for s,cancel := range h.active { if !h.registry.current(s.id,s.revision) || h.registry.blocked(s.ip) { cancel() } }
}
func (h *forwardHub) close() {
 h.mu.Lock(); defer h.mu.Unlock()
 for _,cancel := range h.active { cancel() }
 h.transport.CloseIdleConnections()
}
func (h *forwardHub) ServeHTTP(w http.ResponseWriter, r *http.Request) {
 if !inferenceRoute(r) { problem(w,404,"Inference route not permitted");return }
 key,ok := strings.CutPrefix(r.Header.Get("Authorization"),"Bearer ")
 a,authorized := h.registry.forwardAuth(key)
 if !ok || !authorized || h.registry.blocked(r.RemoteAddr) { problem(w,403,"Forwarding account denied");return }
 target,err := forwardTarget(a.Target)
 if err!=nil { problem(w,503,"Model target is not configured");return }
 ctx,cancel := context.WithTimeout(r.Context(),30*time.Minute)
 defer cancel()
 s:= &forwardSession{a.ID,peerIP(r.RemoteAddr),r.URL.Path,time.Now(),a.Revision}
 h.mu.Lock()
 if !h.registry.current(a.ID,a.Revision) {h.mu.Unlock();problem(w,403,"Forwarding account changed");return}
 count:=0
 for other := range h.active { if other.id==a.ID { count++ } }
 if count>=4 || len(h.active)>=128 { h.mu.Unlock();problem(w,429,"Inference concurrency limit");return }
 h.active[s]=cancel
 h.mu.Unlock()
 defer func(){h.mu.Lock();delete(h.active,s);h.mu.Unlock()}()
 // Existing short workstation deadlines must not interrupt inference streams.
 rc:=http.NewResponseController(w)
 _=rc.SetReadDeadline(time.Now().Add(2*time.Minute))
 _=rc.SetWriteDeadline(time.Now().Add(30*time.Minute))
 r=r.WithContext(ctx)
 r.Body=http.MaxBytesReader(w,r.Body,maxInferenceBody)
 if r.Header.Get("Content-Encoding")=="gzip" {
  gz,e:=gzip.NewReader(r.Body)
  if e!=nil {problem(w,400,"Invalid gzip payload");return}
  defer gz.Close()
  r.Body=http.MaxBytesReader(w,gz,maxInferenceBody)
  r.ContentLength=-1
  r.Header.Del("Content-Encoding")
  r.Header.Del("Content-Length")
 } else if r.Header.Get("Content-Encoding")!="" {problem(w,415,"Unsupported content encoding");return}
 proxy:= &httputil.ReverseProxy{
  Transport:h.transport,FlushInterval:-1,
  Rewrite:func(p *httputil.ProxyRequest){
   p.SetURL(target)
   p.Out.URL.Path=target.Path+strings.TrimPrefix(p.In.URL.Path,"/v1")
   p.Out.URL.RawPath=""
   // Do not propagate caller-controlled auth, cookies, forwarding or routing headers.
   p.Out.Header=make(http.Header)
   for _,name:=range []string{"Accept","Content-Type"} {if v:=p.In.Header.Get(name);v!=""{p.Out.Header.Set(name,v)}}
   p.Out.Header.Set("Accept-Encoding","identity")
   if a.ModelAPIKey!=""{p.Out.Header.Set("Authorization","Bearer "+a.ModelAPIKey)}
  },
  ModifyResponse:func(res *http.Response)error{
   if res.StatusCode>=300&&res.StatusCode<400{return errors.New("upstream redirects not permitted")}
   res.Header.Del("Set-Cookie")
   return nil
  },
  ErrorHandler:func(w http.ResponseWriter,_ *http.Request,_ error){problem(w,502,"Model API unavailable")},
 }
 proxy.ServeHTTP(w,r)
}
func (h *forwardHub) report() string {
 h.mu.Lock();defer h.mu.Unlock()
 var b strings.Builder
 fmt.Fprintf(&b,"\r\nDIRECT FORWARDING: %d active requests\r\n",len(h.active))
 for s:=range h.active{fmt.Fprintf(&b,"  %s | %s | %s | %s\r\n",s.id,s.ip,s.route,time.Since(s.started).Round(time.Second))}
 return b.String()
}
