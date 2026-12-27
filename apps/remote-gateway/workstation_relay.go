package main

import (
 "crypto/sha256"
 "encoding/hex"
 "net/http"
 "regexp"
 "strings"
 "sync"
 "time"
)

// Domain separation: desktop secrets are never valid phone credentials. The
// phone cannot derive the desktop secret from its pairing token.
const desktopPrefix="rf1d_"
const pairingDomain="rimeforge-mobile-v1:"
var localSecretPattern=regexp.MustCompile("^[a-f0-9]{64}$")
func workstationMobileToken(secret string) string{
 sum:=sha256.Sum256([]byte(pairingDomain+secret))
 return hex.EncodeToString(sum[:])
}

type workstationEntry struct{
 g *gateway
 machine string
 lastSeen int64
 ip string
 mobileSeen int64
 mobileIP string
}
type workstationRelay struct{
 mu sync.Mutex
 desktop map[string]*workstationEntry
 mobile map[string]*workstationEntry
 limit int
 stall,grace int64
 registry *registry
 tunnel *tunnelHub
 forward *forwardHub
}
func newWorkstationRelay(limit int,stall,grace int64)*workstationRelay{
 return &workstationRelay{desktop:map[string]*workstationEntry{},mobile:map[string]*workstationEntry{},limit:limit,stall:stall,grace:grace}
}
// Register independently from project snapshots. This is safe to repeat and
// does not invent a project or claim that a VS Code window has connected.
func (r *workstationRelay) register(credential,secret,machine string)(*workstationEntry,int,string){
 r.mu.Lock();defer r.mu.Unlock()
 if r.registry!=nil {
  ok,e:=r.registry.desktop(machine,credential);if e!=nil{return nil,503,"Registry unavailable"};if !ok{return nil,403,"Workstation pending approval or disabled"}
 }
 entry:=r.desktop[credential]
 if entry==nil{
  cutoff:=now()-int64((24*time.Hour)/time.Millisecond)
  for k,old:=range r.desktop{
   if old.lastSeen<cutoff{delete(r.mobile,old.g.mobileToken);delete(r.desktop,k)}
  }
  if len(r.desktop)>=r.limit{return nil,429,"Relay workstation limit reached"}
  mobile:=workstationMobileToken(secret)
  if r.mobile[mobile]!=nil{return nil,409,"Pairing identity conflict"}
  entry=&workstationEntry{g:newGateway(credential,mobile,r.stall,r.grace),machine:machine}
  r.desktop[credential]=entry;r.mobile[mobile]=entry
 }
 if entry.machine!=machine{return nil,409,"Desktop credential belongs to another workstation"}
 entry.lastSeen=now()
 return entry,200,""
}
func (r *workstationRelay) ServeHTTP(w http.ResponseWriter,req *http.Request){
 if r.registry!=nil&&r.registry.blocked(req.RemoteAddr){problem(w,403,"Address blocked");return}
 if strings.HasPrefix(req.URL.Path,"/v1/"){
  if r.forward==nil{problem(w,404,"Direct inference forwarding disabled");return};r.forward.ServeHTTP(w,req);return
 }
 if strings.HasPrefix(req.URL.Path,"/tunnel/"){
  if r.tunnel==nil{problem(w,404,"Inference tunneling disabled");return};r.tunnel.ServeHTTP(w,req);return
 }
 // Certificate discovery uses a complete HTTP exchange rather than abruptly
 // destroying a socket immediately after the client's TLS handshake.
 if req.Method=="GET"&&req.URL.Path=="/health"{
  write(w,200,map[string]any{"service":"rimeforge-relay","pairingVersion":1,"registration":true});return
 }
 auth:=req.Header.Get("Authorization")
 if !strings.HasPrefix(auth,"Bearer "){problem(w,401,"Unauthorized");return}
 credential:=strings.TrimPrefix(auth,"Bearer ")
 if strings.HasPrefix(credential,desktopPrefix){
  secret:=strings.TrimPrefix(credential,desktopPrefix)
  if !localSecretPattern.MatchString(secret){problem(w,401,"Unauthorized");return}
  if req.Method=="POST"&&req.URL.Path=="/desktop/register"{
   var v struct{WorkstationID string `json:"workstationId"`}
   if !decode(w,req,&v){return}
   if !uuid.MatchString(v.WorkstationID){problem(w,400,"Invalid workstation identity");return}
   entry,status,message:=r.register(credential,secret,v.WorkstationID)
   if status!=200{problem(w,status,message);return}
   r.mu.Lock();entry.ip=peerIP(req.RemoteAddr);r.mu.Unlock()
   write(w,200,map[string]bool{"registered":true});return
  }
  if req.Method=="POST"&&req.URL.Path=="/desktop/poll"{
   // Validate the first snapshot before allocating a new tenant.
   var s snapshot
   if !decode(w,req,&s){return}
   if !validSnapshot(s)||!uuid.MatchString(s.WorkstationID){problem(w,400,"Invalid workstation registration");return}
   entry,status,message:=r.register(credential,secret,s.WorkstationID)
   if status!=200{problem(w,status,message);return}
   r.mu.Lock();entry.ip=peerIP(req.RemoteAddr);r.mu.Unlock()
   entry.g.pollSnapshot(w,s);return
  }
  if req.Method!="POST"||req.URL.Path!="/desktop/result"{problem(w,403,"Desktop credential cannot access mobile endpoints");return}
  r.mu.Lock();entry:=r.desktop[credential];r.mu.Unlock()
  if entry==nil{problem(w,401,"Workstation not registered");return}
  if r.registry!=nil&&!r.registry.allowed(entry.machine){problem(w,403,"Workstation disabled");return}
  entry.g.desktop().ServeHTTP(w,req);return
 }
 if !localSecretPattern.MatchString(credential){problem(w,401,"Unauthorized");return}
 if strings.HasPrefix(req.URL.Path,"/desktop/"){problem(w,403,"Phone credential cannot register a desktop");return}
 r.mu.Lock();entry:=r.mobile[credential];r.mu.Unlock()
 if entry==nil{problem(w,401,"Workstation not registered or pairing code incorrect. Open RimeForge on the PC.");return}
 if r.registry!=nil&&!r.registry.allowed(entry.machine){problem(w,403,"Workstation disabled");return}
 r.mu.Lock();entry.mobileSeen=now();entry.mobileIP=peerIP(req.RemoteAddr);r.mu.Unlock()
 entry.g.mobile().ServeHTTP(w,req)
}


func (r *workstationRelay) forgetWorkstation(id string) {
 r.mu.Lock(); defer r.mu.Unlock()
 for credential,entry:=range r.desktop {
  if entry.machine==id {delete(r.mobile,entry.g.mobileToken);delete(r.desktop,credential)}
 }
}
