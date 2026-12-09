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
}
type workstationRelay struct{
 mu sync.Mutex
 desktop map[string]*workstationEntry
 mobile map[string]*workstationEntry
 limit int
 stall,grace int64
}
func newWorkstationRelay(limit int,stall,grace int64)*workstationRelay{
 return &workstationRelay{desktop:map[string]*workstationEntry{},mobile:map[string]*workstationEntry{},limit:limit,stall:stall,grace:grace}
}
func (r *workstationRelay) ServeHTTP(w http.ResponseWriter,req *http.Request){
 auth:=req.Header.Get("Authorization")
 if !strings.HasPrefix(auth,"Bearer "){problem(w,401,"Unauthorized");return}
 credential:=strings.TrimPrefix(auth,"Bearer ")
 if strings.HasPrefix(credential,desktopPrefix){
  secret:=strings.TrimPrefix(credential,desktopPrefix)
  if !localSecretPattern.MatchString(secret){problem(w,401,"Unauthorized");return}
  if req.Method=="POST"&&req.URL.Path=="/desktop/poll"{
   // Validate the first snapshot before allocating a new tenant.
   var s snapshot
   if !decode(w,req,&s){return}
   if !validSnapshot(s)||!uuid.MatchString(s.WorkstationID){problem(w,400,"Invalid workstation registration");return}
   r.mu.Lock()
   entry:=r.desktop[credential]
   if entry==nil{
    cutoff:=now()-int64((24*time.Hour)/time.Millisecond)
    for k,old:=range r.desktop{
     if old.lastSeen<cutoff{delete(r.mobile,old.g.mobileToken);delete(r.desktop,k)}
    }
    if len(r.desktop)>=r.limit{r.mu.Unlock();problem(w,429,"Relay workstation limit reached");return}
    mobile:=workstationMobileToken(secret)
    if r.mobile[mobile]!=nil{r.mu.Unlock();problem(w,409,"Pairing identity conflict");return}
    entry=&workstationEntry{g:newGateway(credential,mobile,r.stall,r.grace),machine:s.WorkstationID,lastSeen:now()}
    r.desktop[credential]=entry;r.mobile[mobile]=entry
   }
   if entry.machine!=s.WorkstationID{r.mu.Unlock();problem(w,409,"Desktop credential belongs to another workstation");return}
   entry.lastSeen=now()
   r.mu.Unlock()
   entry.g.pollSnapshot(w,s);return
  }
  if req.Method!="POST"||req.URL.Path!="/desktop/result"{problem(w,403,"Desktop credential cannot access mobile endpoints");return}
  r.mu.Lock();entry:=r.desktop[credential];r.mu.Unlock()
  if entry==nil{problem(w,401,"Workstation not registered");return}
  entry.g.desktop().ServeHTTP(w,req);return
 }
 if !localSecretPattern.MatchString(credential){problem(w,401,"Unauthorized");return}
 if strings.HasPrefix(req.URL.Path,"/desktop/"){problem(w,403,"Phone credential cannot register a desktop");return}
 r.mu.Lock();entry:=r.mobile[credential];r.mu.Unlock()
 if entry==nil{problem(w,401,"Workstation not registered or pairing code incorrect. Open RimeForge on the PC.");return}
 entry.g.mobile().ServeHTTP(w,req)
}
