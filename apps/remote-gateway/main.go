// RimeForge Remote standalone workstation gateway. No third-party services.
package main

import (
 "bufio"
 "context"
 "crypto/rand"
 "crypto/sha256"
 "crypto/subtle"
 "crypto/ecdsa"
 "crypto/elliptic"
 "crypto/x509"
 "crypto/x509/pkix"
 "encoding/hex"
 "encoding/json"
 "encoding/pem"
 "errors"
 "flag"
 "fmt"
 "io"
 "log"
 "math/big"
 "net"
 "net/http"
 "os"
 "os/exec"
 "path/filepath"
 "regexp"
 "sort"
 "strings"
 "strconv"
 "sync"
 "time"
)

const desktopAddress = "127.0.0.1:8790"
const projectOfflineAfter = int64(15_000)
const projectRetention = int64(120_000)
const maxProjects = 128
var uuid = regexp.MustCompile("^[a-fA-F0-9-]{36}$")
var now = func() int64 { return time.Now().UnixMilli() }

type message struct {
 TS int64 `json:"ts"`
 Kind string `json:"kind"`
 Text string `json:"text"`
 Partial bool `json:"partial"`
}
type chatSummary struct {
 ID string `json:"id"`
 Title string `json:"title"`
 Status string `json:"status"`
 UpdatedAt int64 `json:"updatedAt"`
}
type snapshot struct {
 ID string `json:"id"`
 Project string `json:"project"`
 Kind string `json:"kind,omitempty"`
 ParentProjectID string `json:"parentProjectId,omitempty"`
 TaskID string `json:"taskId"`
 Title string `json:"title"`
 Phase string `json:"phase"`
 Focused bool `json:"focused"`
 Ready bool `json:"ready"`
 Running bool `json:"running"`
 Busy bool `json:"busy"`
 Queued int `json:"queued"`
 TerminalRunning bool `json:"terminalRunning"`
 Messages []message `json:"messages"`
 Chats []chatSummary `json:"chats,omitempty"`
 Workstation string `json:"workstation,omitempty"`
 WorkstationID string `json:"workstationId,omitempty"`
 PendingKind string `json:"pendingKind,omitempty"`
 PendingTs int64 `json:"pendingTs,omitempty"`
 Capabilities json.RawMessage `json:"capabilities,omitempty"`
 Catalog json.RawMessage `json:"catalog,omitempty"`
}
type command struct {
 ID string `json:"id"`
 Action string `json:"action"`
 TaskID string `json:"taskId"`
 Prompt string `json:"prompt,omitempty"`
 ProjectID string `json:"projectId"`
 Created int64 `json:"created"`
 Status string `json:"status"`
 Error string `json:"error,omitempty"`
 TargetTaskID string `json:"targetTaskId,omitempty"`
 Offset int `json:"offset,omitempty"`
 History []message `json:"history,omitempty"`
 Total int `json:"total,omitempty"`
 ControlID string `json:"controlId,omitempty"`
 Value json.RawMessage `json:"value,omitempty"`
 InteractionTs int64 `json:"interactionTs,omitempty"`
 InteractionKind string `json:"interactionKind,omitempty"`
}
type alert struct { ID string `json:"id"`; Kind string `json:"kind"`; Text string `json:"text"` }
type project struct {
 snapshot
 LastSeen int64 `json:"lastSeen"`
 LastActivity int64 `json:"lastActivity"`
 State string `json:"state"`
 Alerts []alert `json:"alerts"`
 Command *command `json:"command,omitempty"`
 digest [32]byte
 finishedAt int64
 CompletionID string `json:"completionId,omitempty"`
 acknowledged bool
}
type gateway struct {
 mu sync.Mutex
 projects map[string]*project
 commands map[string]*command
 desktopToken, mobileToken string
 stall, grace int64
}
func newGateway(desktop, mobile string, stall, grace int64) *gateway {
 return &gateway{projects:map[string]*project{},commands:map[string]*command{},desktopToken:desktop,mobileToken:mobile,stall:stall,grace:grace}
}
func authorized(r *http.Request, token string) bool {
 return subtle.ConstantTimeCompare([]byte(r.Header.Get("Authorization")), []byte("Bearer "+token)) == 1
}
func write(w http.ResponseWriter, status int, v any) {
 w.Header().Set("Content-Type","application/json")
 w.Header().Set("Cache-Control","no-store")
 w.WriteHeader(status)
 _ = json.NewEncoder(w).Encode(v)
}
func problem(w http.ResponseWriter,status int,msg string){write(w,status,map[string]string{"error":msg})}
func decode(w http.ResponseWriter,r *http.Request,v any) bool {
 r.Body=http.MaxBytesReader(w,r.Body,2*1024*1024)
 dec:=json.NewDecoder(r.Body)
 if err:=dec.Decode(v);err!=nil {problem(w,400,"Invalid request");return false}
 if err:=dec.Decode(new(any));err!=io.EOF {problem(w,400,"Unexpected trailing data");return false}
 return true
}
func auth(token string, handler http.Handler) http.Handler {
 return http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){
  if !authorized(r,token){problem(w,401,"Unauthorized");return}
  handler.ServeHTTP(w,r)
 })
}
func isFinished(p string) bool {return p=="completed"||p=="awaiting_followup"||p=="error"}
func isWorking(s snapshot) bool {return s.Running||s.Phase=="streaming"}
func meaningful(s snapshot) [32]byte {
 // Heartbeat, focus and polling are deliberately excluded from progress.
 data,_:=json.Marshal([]any{s.TaskID,s.Phase,s.Running,s.Queued,s.TerminalRunning,s.Messages})
 return sha256.Sum256(data)
}
func (g *gateway) desktop() http.Handler {
 mux:=http.NewServeMux()
 mux.HandleFunc("POST /desktop/poll",g.poll)
 mux.HandleFunc("POST /desktop/result",g.result)
 return auth(g.desktopToken,mux)
}
func (g *gateway) mobile() http.Handler {
 mux:=http.NewServeMux()
 mux.HandleFunc("GET /projects",g.list)
 mux.HandleFunc("POST /commands",g.enqueue)
 mux.HandleFunc("POST /ack",g.ack)
 mux.HandleFunc("GET /command",g.commandResult)
 return auth(g.mobileToken,mux)
}
func validSnapshot(s snapshot) bool {
 return uuid.MatchString(s.ID)&&(s.Kind==""||s.Kind=="openbot"&&uuid.MatchString(s.ParentProjectID))&&len(s.Project)<=200&&len(s.TaskID)<=200&&len(s.Messages)<=80&&len(s.Chats)<=2000&&len(s.Workstation)<=180
}
func (g *gateway) poll(w http.ResponseWriter,r *http.Request){
 var s snapshot
 if !decode(w,r,&s){return}
 if !validSnapshot(s){problem(w,400,"Invalid project snapshot");return}
 g.pollSnapshot(w,s)
}
// Called with g.mu held. Retire old window registrations, not saved desktop chats.
// Keep command receipts so retrying a command ID can never replay an action.
func (g *gateway) expireCommand(p *project,t int64) {
 if c:=p.Command;c!=nil {
  if c.Status=="queued"&&t-c.Created>30_000 {c.Status="expired";c.Error="Desktop did not claim command"}
  if c.Status=="claimed"&&t-c.Created>60_000 {c.Status="unknown";c.Error="Outcome unknown; inspect desktop before repeating"}
 }
}
func (g *gateway) pruneProjects(t int64) {
 for id,p:=range g.projects {
  if t-p.LastSeen>projectOfflineAfter {g.expireCommand(p,t)}
  if t-p.LastSeen>projectRetention {delete(g.projects,id)}
 }
}
// Under capacity pressure only reclaim a disconnected registration without
// an outstanding command; never merge or evict two genuinely live windows.
func (g *gateway) reclaimProject(t int64) bool {
 var oldest *project
 for _,p:=range g.projects {
  if t-p.LastSeen<=projectOfflineAfter {continue}
  if c:=p.Command;c!=nil&&(c.Status=="queued"||c.Status=="claimed"){continue}
  if oldest==nil||p.LastSeen<oldest.LastSeen||(p.LastSeen==oldest.LastSeen&&p.ID<oldest.ID){oldest=p}
 }
 if oldest==nil{return false}
 delete(g.projects,oldest.ID)
 return true
}
func (g *gateway) pollSnapshot(w http.ResponseWriter,s snapshot){
 g.mu.Lock();defer g.mu.Unlock()
 t:=now()
 g.pruneProjects(t)
 p:=g.projects[s.ID]
 if p==nil{
  if len(g.projects)>=maxProjects&&!g.reclaimProject(t){problem(w,429,"Too many desktop instances");return}
  p=&project{LastActivity:t};g.projects[s.ID]=p
 }
 previousCompletion:=p.CompletionID
 d:=meaningful(s)
 if d!=p.digest {p.LastActivity=t;p.digest=d}
 if p.TaskID!=s.TaskID || (isWorking(s)&&!isWorking(p.snapshot)) {
  p.finishedAt=0;p.acknowledged=false;p.CompletionID=""
 }
 if s.PendingKind==""&&isFinished(s.Phase)&&p.Phase!=""&&s.TaskID!=""&&(p.TaskID!=s.TaskID||p.PendingKind!=""||!isFinished(p.Phase)) {
  p.finishedAt=t;p.CompletionID=s.ID+":"+s.TaskID+":"+fmt.Sprint(t);p.acknowledged=false
 }
 // Focus can acknowledge only an already existing completion for the same task.
 // A focus transition concurrent with completion does not prove the new result was read.
 if previousCompletion!=""&&previousCompletion==p.CompletionID&&p.TaskID==s.TaskID&&!p.Focused&&s.Focused{p.acknowledged=true}
 if s.Chats==nil{s.Chats=p.Chats}
 p.snapshot=s;p.LastSeen=t
 if c:=p.Command;c!=nil && c.Status=="queued" {
  if t-c.Created>30_000{c.Status="expired";c.Error="Desktop did not claim command"} else if !s.Busy {c.Status="claimed";write(w,200,map[string]any{"command":c});return}
 }
 write(w,200,map[string]any{})
}
func (g *gateway) result(w http.ResponseWriter,r *http.Request){
 var v struct{ID string `json:"id"`;CommandID string `json:"commandId"`;Error string `json:"error"`;History []message `json:"history"`;Total int `json:"total"`}
 if !decode(w,r,&v){return}
 g.mu.Lock();defer g.mu.Unlock()
 c:=g.commands[v.CommandID]
 if c==nil||c.ProjectID!=v.ID||c.Status!="claimed"{problem(w,409,"Unknown command result");return}
 if v.Error!=""{c.Status="failed";c.Error=v.Error}else{c.Status="accepted";if c.Action=="inspect"&&len(v.History)<=80{c.History=v.History;c.Total=v.Total}}
 write(w,200,map[string]bool{"ok":true})
}
func (g *gateway) list(w http.ResponseWriter,r *http.Request){
 // Legacy clients get all messages; new clients request only their selected transcript.
 transcript:=r.URL.Query().Get("transcript")
 compact:=transcript!=""
 if compact&&transcript!="none"&&!uuid.MatchString(transcript){problem(w,400,"Invalid transcript selection");return}
 g.mu.Lock()
 t:=now();g.pruneProjects(t);out:=make([]project,0,len(g.projects))
 for _,p:=range g.projects {
  p.Alerts=[]alert{}
  p.State=p.Phase
  if t-p.LastSeen>projectOfflineAfter {
   p.State="disconnected"
   p.Alerts=append(p.Alerts,alert{p.ID+":offline:"+fmt.Sprint(p.LastSeen),"disconnected","Desktop heartbeat lost"})
  } else if p.PendingKind=="question" {p.Alerts=append(p.Alerts,alert{p.ID+":question:"+fmt.Sprint(p.PendingTs),"question","Model is waiting for your answer"})
  } else if p.Phase=="awaiting_approval" {
   p.Alerts=append(p.Alerts,alert{p.ID+":approval:"+fmt.Sprint(p.LastActivity),"approval","Desktop approval required"})
  } else if isWorking(p.snapshot)&&t-p.LastActivity>=g.stall {
   p.State="possibly_stalled"
   kind:="stall";text:="No meaningful task progress"
   if p.TerminalRunning{kind="slow_terminal";text="Long-running terminal command; inspect before stopping"}
   p.Alerts=append(p.Alerts,alert{p.ID+":stall:"+fmt.Sprint(p.LastActivity),kind,text})
  }
  if p.finishedAt>0&&!p.acknowledged&&(!p.Focused||t-p.finishedAt>=g.grace||p.Phase=="error"){
   p.Alerts=append(p.Alerts,alert{p.CompletionID,p.Phase,"Task "+strings.ReplaceAll(p.Phase,"_"," ")})
  }
  g.expireCommand(p,t)
  copy:=*p
  if p.Command!=nil{summary:=*p.Command;summary.History=nil;copy.Command=&summary}
  if compact {
   // Heartbeat timestamps change every poll, but state/alerts/lastActivity still
   // represent liveness. Exclude heartbeats from the opt-in conditional representation.
   copy.LastSeen=0
   if p.ID!=transcript{copy.Messages=nil}
  }
  out=append(out,copy)
 }
 g.mu.Unlock()
 sort.Slice(out,func(i,j int)bool{return out[i].ID<out[j].ID})
 writeMobileJSON(w,r,out,compact)
}
func (g *gateway) enqueue(w http.ResponseWriter,r *http.Request){
 var c command
 if !decode(w,r,&c){return}
 if !uuid.MatchString(c.ID)||len(c.Prompt)>32000 {problem(w,400,"Invalid command");return}
 if c.Action!="new"&&c.Action!="queue"&&c.Action!="shove"&&c.Action!="stop"&&c.Action!="inspect"&&c.Action!="resume"&&c.Action!="answer"&&c.Action!="control"&&c.Action!="open_project"&&c.Action!="create_project"{problem(w,400,"Unsupported action");return}
 if c.Action!="stop"&&c.Action!="inspect"&&c.Action!="control"&&!(c.Action=="open_project"&&c.TargetTaskID!="")&&strings.TrimSpace(c.Prompt)==""{problem(w,400,"Prompt required");return}
 g.mu.Lock();defer g.mu.Unlock()
 if old:=g.commands[c.ID];old!=nil {
  if old.ProjectID!=c.ProjectID||old.TaskID!=c.TaskID||old.Action!=c.Action||old.Prompt!=c.Prompt||old.TargetTaskID!=c.TargetTaskID||old.Offset!=c.Offset||old.ControlID!=c.ControlID||string(old.Value)!=string(c.Value)||old.InteractionTs!=c.InteractionTs||old.InteractionKind!=c.InteractionKind{problem(w,409,"Command ID already used");return}
  write(w,200,old);return
 }
 p:=g.projects[c.ProjectID]
 if p==nil||now()-p.LastSeen>projectOfflineAfter{problem(w,409,"Desktop disconnected");return}
 if c.Action!="inspect"&&c.Action!="open_project"&&c.Action!="create_project"&&p.TaskID!=c.TaskID {problem(w,409,"Chat changed; refresh first");return}
 if c.Action=="answer"&&(c.InteractionTs==0||c.InteractionTs!=p.PendingTs||c.InteractionKind!=p.PendingKind){problem(w,409,"Interaction no longer pending");return}
 if c.Action=="control"&&(c.ControlID==""||len(c.ControlID)>128||len(c.Value)>4096){problem(w,400,"Invalid capability request");return}
 if c.Action=="inspect"||c.Action=="resume"{
  found:=false
  for _,chat:=range p.Chats{if chat.ID==c.TargetTaskID{found=true;break}}
  if !found||c.Offset<0{problem(w,404,"Chat not found in this project");return}
 }
 if p.Command!=nil&&(p.Command.Status=="queued"||p.Command.Status=="claimed"){problem(w,409,"A command is outstanding");return}
 if (c.Action=="new"||c.Action=="resume")&&(!p.Ready||isWorking(p.snapshot)||p.Queued>0||p.Phase=="awaiting_approval"){problem(w,409,"Desktop not ready or busy");return}
 if c.Action!="new"&&c.Action!="inspect"&&c.Action!="resume"&&c.Action!="control"&&c.Action!="open_project"&&c.Action!="create_project"&&p.TaskID==""{problem(w,409,"No active chat");return}
 if len(g.commands)>=10000{problem(w,429,"Command registry full; restart gateway");return}
 if c.Action=="inspect"{for _,old:=range g.commands{if old.ProjectID==c.ProjectID&&old.Action=="inspect"{old.History=nil}}}
 c.Created=now();c.Status="queued";c.Error="";c.History=nil;c.Total=0
 g.commands[c.ID]=&c;p.Command=&c
 write(w,202,&c)
}
func (g *gateway) commandResult(w http.ResponseWriter,r *http.Request){
 g.mu.Lock()
 c:=g.commands[r.URL.Query().Get("id")]
 if c==nil{g.mu.Unlock();problem(w,404,"Command not found");return}
 result:=*c
 g.mu.Unlock()
 writeMobileJSON(w,r,result,false)
}
func (g *gateway) ack(w http.ResponseWriter,r *http.Request){
 var v struct{ProjectID string `json:"projectId"`;AlertID string `json:"alertId"`}
 if !decode(w,r,&v){return}
 g.mu.Lock();defer g.mu.Unlock()
 p:=g.projects[v.ProjectID];if p==nil||v.AlertID==""||p.CompletionID!=v.AlertID{problem(w,409,"Alert no longer current");return}
 p.acknowledged=true;write(w,200,map[string]bool{"ok":true})
}
func token(file string)(string,error){
 b,err:=os.ReadFile(file)
 if err==nil {s:=strings.TrimSpace(string(b));if len(s)!=64{return "",errors.New("invalid token file")};if _,e:=hex.DecodeString(s);e!=nil{return "",e};return s,nil}
 if !os.IsNotExist(err){return "",err}
 b=make([]byte,32);if _,err=rand.Read(b);err!=nil{return "",err};s:=hex.EncodeToString(b)
 f,err:=os.OpenFile(file,os.O_WRONLY|os.O_CREATE|os.O_EXCL,0600);if err!=nil{return "",err}
 defer f.Close();_,err=f.WriteString(s);return s,err
}
func certificate(dir string)(string,string,string,error){
 certFile,keyFile:=filepath.Join(dir,"remote.crt"),filepath.Join(dir,"remote.key")
 cert,err:=os.ReadFile(certFile)
 if os.IsNotExist(err){
  key,e:=ecdsa.GenerateKey(elliptic.P256(),rand.Reader);if e!=nil{return "","","",e}
  serial,e:=rand.Int(rand.Reader,new(big.Int).Lsh(big.NewInt(1),128));if e!=nil{return "","","",e}
  tmpl:=&x509.Certificate{SerialNumber:serial,Subject:pkix.Name{CommonName:"RimeForge Remote"},NotBefore:time.Now().Add(-time.Hour),NotAfter:time.Now().AddDate(5,0,0),KeyUsage:x509.KeyUsageDigitalSignature,ExtKeyUsage:[]x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth}}
  der,e:=x509.CreateCertificate(rand.Reader,tmpl,tmpl,&key.PublicKey,key);if e!=nil{return "","","",e}
  keyDER,e:=x509.MarshalPKCS8PrivateKey(key);if e!=nil{return "","","",e}
  if e=os.WriteFile(keyFile,pem.EncodeToMemory(&pem.Block{Type:"PRIVATE KEY",Bytes:keyDER}),0600);e!=nil{return "","","",e}
  cert=pem.EncodeToMemory(&pem.Block{Type:"CERTIFICATE",Bytes:der})
  if e=os.WriteFile(certFile,cert,0600);e!=nil{return "","","",e}
 }else if err!=nil{return "","","",err}
 block,_:=pem.Decode(cert);if block==nil{return "","","",errors.New("invalid certificate")}
 fp:=sha256.Sum256(block.Bytes)
 return certFile,keyFile,hex.EncodeToString(fp[:]),nil
}
// The lookup sends no pairing credentials; an unavailable lookup must never stop the gateway.
func publicIP() (string,error) {
 var last error
 for _,endpoint:=range []string{"https://api.ipify.org","https://checkip.amazonaws.com","https://icanhazip.com"} {
  ip,e:=lookupPublicIP(endpoint);if e==nil{return ip,nil};last=e
 }
 return "",fmt.Errorf("all public IP services failed: %w",last)
}
func lookupPublicIP(endpoint string) (string,error) {
 client:=&http.Client{
  Timeout:4*time.Second,
  CheckRedirect:func(_ *http.Request,_ []*http.Request)error{return http.ErrUseLastResponse},
 }
 res,err:=client.Get(endpoint)
 if err!=nil{return "",err}
 defer res.Body.Close()
 if res.StatusCode!=http.StatusOK{return "",fmt.Errorf("IP lookup returned HTTP %d",res.StatusCode)}
 data,err:=io.ReadAll(io.LimitReader(res.Body,128));if err!=nil{return "",err}
 ip:=net.ParseIP(strings.TrimSpace(string(data)))
 if ip==nil||!ip.IsGlobalUnicast()||ip.IsPrivate(){return "",errors.New("IP lookup returned no public address")}
 return ip.String(),nil
}

func displayEndpoints(addr net.Addr, advertised string, discover bool) {
 host,port,err:=net.SplitHostPort(addr.String());if err!=nil{return}
 ip:=net.ParseIP(host)
 if ip!=nil&&ip.IsLoopback(){
  fmt.Println("Mobile listener is loopback-only. Choose a LAN or overlay bind address in the startup menu for remote access.")
  return
 }
 if ip!=nil&&ip.IsUnspecified(){
  addresses,_:=net.InterfaceAddrs()
  for _,a:=range addresses{
   local,_,e:=net.ParseCIDR(a.String())
   if e==nil&&!local.IsLoopback()&&local.To4()!=nil&&local.IsGlobalUnicast(){
    fmt.Println("LAN/VPN endpoint:",net.JoinHostPort(local.String(),port))
   }
  }
 }else{fmt.Println("Local endpoint:",net.JoinHostPort(host,port))}
 if advertised!=""{fmt.Println("Configured hosted endpoint (reachability not verified):",advertised);return}
 if discover{
  if external,e:=publicIP();e==nil{
   fmt.Println("Public IP (informational only):",external)
   fmt.Println("Direct listener is not NAT traversal. For remote access without router changes, choose Tailscale in the startup menu or connect to an already-reachable hosted relay.")
  }else{fmt.Println("Public IP unavailable:",e,"— public IP discovery is not required for overlay connections.")}
 }
}
// Each account gets its own registry and two distinct random bearer tokens.
// Desktop credentials cannot read or control mobile endpoints.
func accountRouter(accounts []*gateway, desktopOnly bool) http.Handler {
 type route struct{token string; handler http.Handler}
 routes:=[]route{}
 for _,g:=range accounts{
  routes=append(routes,route{g.desktopToken,g.desktop()})
  if !desktopOnly{routes=append(routes,route{g.mobileToken,g.mobile()})}
 }
 return http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){
  for _,entry:=range routes{
   if authorized(r,entry.token){
    entry.handler.ServeHTTP(w,r);return
   }
  }
  problem(w,401,"Unauthorized")
 })
}
func loadAccount(dir string,stall,grace int64)(*gateway,error){
 desktop,e:=token(filepath.Join(dir,"desktop-token"));if e!=nil{return nil,e}
 mobile,e:=token(filepath.Join(dir,"mobile-token"));if e!=nil{return nil,e}
 return newGateway(desktop,mobile,stall,grace),nil
}
// Bind a shared gateway only to this machine's authenticated overlay interface.
// A fixed port preserves pairing; port 0 is optional. The VPN
// handles NAT traversal (with a relay fallback); this is not WebRTC.
func overlayListenAddress(port string) (string,error) {
 ctx,cancel:=context.WithTimeout(context.Background(),5*time.Second)
 defer cancel()
 binary,err:=exec.LookPath("tailscale")
 if err!=nil && os.Getenv("ProgramFiles")!="" {
  candidate:=filepath.Join(os.Getenv("ProgramFiles"),"Tailscale","tailscale.exe")
  if _,e:=os.Stat(candidate);e==nil{binary=candidate;err=nil}
 }
 if err!=nil{return "",errors.New("Tailscale CLI not found; install and connect Tailscale on the PC and Android")}
 output,err:=exec.CommandContext(ctx,binary,"ip","-4").Output()
 if err!=nil{return "",errors.New("Tailscale is not connected")}
 _,network,_:=net.ParseCIDR("100.64.0.0/10")
 ip:=net.ParseIP(strings.TrimSpace(string(output)))
 if ip==nil||!network.Contains(ip){return "",errors.New("No valid Tailscale IPv4 address")}
 return net.JoinHostPort(ip.String(),port),nil
}
// LAN mode binds one explicit private interface, never a wildcard or a public IP.
func lanListenAddress(address string)(string,error){
 host,port,e:=net.SplitHostPort(address);if e!=nil{return "",e}
 ip:=net.ParseIP(host)
 if ip==nil||(!ip.IsUnspecified()&&!ip.IsPrivate()){return "",errors.New("Choose a private LAN IP in Bind address")}
 if !ip.IsUnspecified(){return address,nil}
 addresses,e:=net.InterfaceAddrs();if e!=nil{return "",e}
 var candidates []string
 for _,a:=range addresses{v,_,err:=net.ParseCIDR(a.String());if err==nil&&v.To4()!=nil&&v.IsPrivate(){candidates=append(candidates,v.String())}}
 if len(candidates)!=1{return "",fmt.Errorf("Select a private LAN IP in Bind address (found: %s)",strings.Join(candidates,", "))}
 return net.JoinHostPort(candidates[0],port),nil
}
func main(){
 if len(os.Args)==2&&os.Args[1]=="--version"{fmt.Println(gatewayVersion);return}
 listen:=flag.String("listen","0.0.0.0:8789","Relay listener; all IPv4 interfaces by default; :0 selects an ephemeral port")
 overlay:=flag.Bool("overlay",false,"Bind to the local Tailscale interface; no inbound router port forwarding")
 advertised:=flag.String("advertise","","Optional public hostname/IP and external port, e.g. example.net:8789")
 discover:=flag.Bool("discover-public-ip",true,"Look up the public IP via api.ipify.org at startup")
 stall:=flag.Int("stall",120,"seconds without meaningful progress")
 grace:=flag.Int("grace",90,"seconds before foreground completion alert")
 maxWorkstations:=flag.Int("max-workstations",128,"Maximum concurrently registered workstation identities")
 local:=flag.Bool("local",false,"Legacy direct single-PC mode (not needed for a shared relay)")
 tunnelHost:=flag.String("tunnel-host","","Run an outbound inference host using this JSON config")
 tunnelClient:=flag.String("tunnel-client","","Run a loopback inference client using this JSON config")
 generateKey:=flag.Bool("generate-tunnel-key",false,"Generate an independent end-to-end tunnel key")
 flag.Parse()
 if *generateKey {key,e:=randomSecret();if e!=nil{log.Fatal(e)};fmt.Println(key);return}
 home,err:=os.UserHomeDir();if err!=nil{log.Fatal(err)}
 dir:=filepath.Join(home,".rimeforge","remote");if err=os.MkdirAll(dir,0700);err!=nil{log.Fatal(err)}
 if *tunnelHost!=""||*tunnelClient!="" {
  if *tunnelHost!=""&&*tunnelClient!=""{log.Fatal("Select one tunnel endpoint role")}
  file:=*tunnelHost;if file==""{file=*tunnelClient};c,e:=readEndpointConfig(file);if e!=nil{log.Fatal(e)}
  if *tunnelHost!=""{e=runTunnelHost(c,dir)}else{e=runTunnelClient(c)};if e!=nil{log.Fatal(e)};return
 }
 updater:=newGatewayUpdater(dir)
 if len(os.Args)==1&&launchPlatformGUI(dir,updater){return}
 var ml,extensionListener net.Listener
 autoUpdate:=false
 lanOnly:=false
 if len(os.Args)==1 {
  reader:=bufio.NewReader(os.Stdin)
  settings:=filepath.Join(dir,"gateway-settings.json")
  c,e:=readGatewayConfig(settings)
  startSaved:=os.Getenv("RIMEFORGE_GATEWAY_START_SAVED")=="1"&&e==nil
  os.Unsetenv("RIMEFORGE_GATEWAY_START_SAVED")
  if e!=nil{fmt.Println("Could not load saved settings:",e);c=defaultGatewayConfig()}
  // A previously downloaded version should own the startup menu, not the
  // stale original launcher. Do not auto-start the listener before selection.
  if !startSaved&&e==nil{
   launched,updateErr:=updater.launchPending(false)
   if updateErr!=nil{fmt.Println("Relay update handoff:",updateErr)}
   if launched{return}
  }
  for {
   if !startSaved{
    next,start,e:=gatewayMenu(reader,os.Stdout,c,settings,publicIP,updater);if e!=nil{log.Fatal(e)};if !start{return}
    c=next
   }
   // The child launched by the updater is already the checked version.
   fromUpdater:=startSaved
   startSaved=false
   autoUpdate=c.AutoUpdate
   if autoUpdate&&!fromUpdater{updater.checkBeforeStart()}
   launched,updateErr:=updater.launchPending(true)
   if updateErr!=nil{fmt.Println("Relay update:",updateErr,"— original executable retained.")}
   if launched{return}
   address:=c.Listen
   if c.Mode=="overlay" {
    _,port,_:=net.SplitHostPort(c.Listen)
    address,e=retryGateway(c,os.Stdout,func()(string,error){return overlayListenAddress(port)},time.Sleep)
    if e!=nil{fmt.Println("Cannot start overlay. Install/connect Tailscale or select an already-reachable relay. No direct-listener fallback:",e);continue}
   }else if c.Mode=="lan"{
    address,e=lanListenAddress(c.Listen);if e!=nil{fmt.Println("Cannot start LAN mode:",e);continue}
   }
   ml,e=retryGateway(c,os.Stdout,func()(net.Listener,error){return net.Listen("tcp",address)},time.Sleep)
   if e!=nil{fmt.Println("Cannot bind listener. Retry or change port/address:",e);continue}
   if c.Mode!="local"&&c.LocalExtensionPort!=0{
    extensionAddress:=net.JoinHostPort("127.0.0.1",strconv.Itoa(c.LocalExtensionPort))
    extensionListener,e=retryGateway(c,os.Stdout,func()(net.Listener,error){return net.Listen("tcp",extensionAddress)},time.Sleep)
    if e!=nil{ml.Close();ml=nil;fmt.Println("Cannot bind fixed local extension port. Choose L to change it or set 0 to disable:",e);continue}
   }
   *listen=c.Listen;*advertised=c.Advertised;*discover=c.Discover;*stall=c.Stall;*grace=c.Grace;*maxWorkstations=c.MaxWorkstations
   *overlay=c.Mode=="overlay";*local=c.Mode=="local";lanOnly=c.Mode=="lan"
   break
  }
 }
 if *overlay && ml==nil {
  if *local{log.Fatal("Overlay mode uses the shared relay protocol; do not combine with -local")}
  _,port,e:=net.SplitHostPort(*listen);if e!=nil{log.Fatal(e)}
  address,e:=overlayListenAddress(port);if e!=nil{log.Fatal(e)}
  *listen=address
 }
 if *stall<30||*grace<0||*maxWorkstations<1||*maxWorkstations>1024{log.Fatal("Invalid relay limits")}
 if ml==nil{ml,err=net.Listen("tcp",*listen);if err!=nil{log.Fatal(err)}}
 defer ml.Close()
 if extensionListener!=nil{defer extensionListener.Close()}
 if autoUpdate {go updater.stagePeriodically()}
 cert,key,fp,err:=certificate(dir);if err!=nil{log.Fatal(err)}
 server:=func(handler http.Handler)*http.Server{return &http.Server{Handler:handler,ReadHeaderTimeout:5*time.Second,ReadTimeout:10*time.Second,WriteTimeout:15*time.Second,IdleTimeout:30*time.Second,MaxHeaderBytes:8192}}
 fmt.Printf("RimeForge Remote listening on %s (encryption automatic)\n",ml.Addr())
 fmt.Printf("Relay certificate fingerprint: %s\n",fp)
 if *overlay {fmt.Printf("Overlay pairing endpoint: https://%s\nConnect both devices to the same authorized tailnet. No router port forwarding. Re-pair only if the address or port changes.\n",ml.Addr())}
 if lanOnly {fmt.Printf("LAN pairing endpoint: https://%s\nLocal network access only; use overlay for internet access without router changes.\n",ml.Addr())}
 if *overlay||lanOnly {
  if *discover {go func(){if ip,e:=publicIP();e==nil{fmt.Println("Public IP (informational only):",ip)}else{fmt.Println("Public IP lookup failed:",e)}}()}
 }else{go displayEndpoints(ml.Addr(),*advertised,*discover)}
 if *local{
  dl,e:=net.Listen("tcp",desktopAddress);if e!=nil{log.Fatal(e)}
  g,e:=loadAccount(dir,int64(*stall)*1000,int64(*grace)*1000);if e!=nil{log.Fatal(e)}
  go func(){log.Fatal(server(g.desktop()).Serve(dl))}()
  fmt.Printf("Legacy single-PC mode. Pairing token: %s\nKeep it private. Never forward port 8790.\n",g.mobileToken)
  log.Fatal(server(g.mobile()).ServeTLS(ml,cert,key))
 }else{
  fmt.Printf("Shared relay mode: up to %d workstation identities.\n",*maxWorkstations)
  fmt.Println("No server-generated pairing token or user provisioning. Each workstation generates its own credentials.")
  fmt.Println("In RimeForge use Remote: Connect to Relay, then copy the PC's pairing code to Android.")
  relay:=newWorkstationRelay(*maxWorkstations,int64(*stall)*1000,int64(*grace)*1000)
  registry,e:=newRegistry(registryPath(dir));if e!=nil{log.Fatal(e)}
  relay.registry=registry;relay.tunnel=newTunnelHub(registry);relay.forward=newForwardHub(registry)
  go func(){for range time.NewTicker(time.Second).C{relay.tunnel.enforce();relay.forward.enforce()}}()
  if extensionListener!=nil{
   mobileEndpoint:=relayMobileEndpoint(ml.Addr(),*advertised,*overlay||lanOnly)
   fmt.Printf("Fixed local extension endpoint: https://%s (same relay certificate)\n",extensionListener.Addr())
   if mobileEndpoint==""{fmt.Println("Phone endpoint unavailable: set Advertised address in hosted mode, or use LAN/Tailscale.")}else{fmt.Println("Phone pairing endpoint:",mobileEndpoint)}
   go func(){log.Fatal(server(localExtensionHandler(relay,mobileEndpoint)).ServeTLS(extensionListener,cert,key))}()
  }
  log.Fatal(server(relay).ServeTLS(ml,cert,key))
 }
}
