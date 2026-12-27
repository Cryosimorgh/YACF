package main

import (
 "net/http"
 "net/http/httptest"
 "path/filepath"
 "strings"
 "testing"
 "context"
 "time"
)
func TestAccountAdministration(t *testing.T){
 file:=filepath.Join(t.TempDir(),"registry.json")
 r,_:=newRegistry(file)
 pin:=strings.Repeat("a",64)
 id,key,e:=r.createForward("old","http://model:8080/agent/v1","private",pin);if e!=nil{t.Fatal(e)}
 original,_:=r.account(id)
 if e=r.editAccount(id,"renamed","http://model:8000/agent/v1","",false);e!=nil{t.Fatal(e)}
 a,ok:=r.forwardAuth(key)
 if !ok||a.Name!="renamed"||a.ModelAPIKey!="private"||a.Target!="http://model:8000/agent/v1"||r.current(id,original.Revision){t.Fatal("edit did not preserve key or invalidate previous sessions")}
 h:=newForwardHub(r)
 ctx,cancel:=context.WithCancel(context.Background())
 h.active[&forwardSession{id:id,revision:a.Revision}]=cancel
 next,_,_,e:=r.rotateAccount(id,pin);if e!=nil||next==key{t.Fatal("rotate failed",e)}
 h.enforce()
 select{case <-ctx.Done():case <-time.After(time.Second):t.Fatal("old stream not cancelled")}
 if _,ok=r.forwardAuth(key);ok{t.Fatal("old key accepted")}
 if _,ok=r.forwardAuth(next);!ok{t.Fatal("new key rejected")}
 if e=r.editAccount(id,"renamed",a.Target,"",true);e!=nil{t.Fatal(e)}
 a,_=r.account(id);if a.ModelAPIKey!=""{t.Fatal("key not cleared")}
 if e=r.deleteAccount(id);e!=nil{t.Fatal(e)}
 if _,ok=r.forwardAuth(next);ok{t.Fatal("deleted key accepted")}
 machine:="12345678-1234-1234-1234-123456789abc"
 if ok,e=r.desktop(machine,"credential");!ok||e!=nil{t.Fatal("register",e)}
 if e=r.deleteAccount(machine);e!=nil{t.Fatal(e)}
 if ok,e=r.desktop(machine,"credential");ok||e!=nil{t.Fatal("deleted workstation re-registered")}
 tunnel,host,client,e:=r.createTunnel("tunnel");if e!=nil{t.Fatal(e)}
 rev,ok:=r.tunnelRevision(tunnel,host,"host");if !ok{t.Fatal("host auth")}
 _,newHost,newClient,e:=r.rotateAccount(tunnel,pin);if e!=nil{t.Fatal(e)}
 if r.tunnelAuth(tunnel,host,"host")||r.tunnelAuth(tunnel,client,"client")||r.current(tunnel,rev){t.Fatal("old tunnel credentials still accepted")}
 if !r.tunnelAuth(tunnel,newHost,"host")||!r.tunnelAuth(tunnel,newClient,"client"){t.Fatal("new tunnel credentials rejected")}
 reloaded,e:=newRegistry(file);if e!=nil{t.Fatal(e)}
 if _,ok=reloaded.account(id);ok{t.Fatal("deleted account persisted")}
 if ok,e=reloaded.desktop(machine,"credential");ok||e!=nil{t.Fatal("deleted workstation reappeared after restart")}
 if !reloaded.tunnelAuth(tunnel,newHost,"host"){t.Fatal("rotation not persisted")}
}
func TestProbeForwardModel(t *testing.T){
 model:=httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){
  if r.URL.Path!="/agent/v1/models"{w.WriteHeader(404);return}
  if r.Header.Get("Authorization")!="Bearer upstream"{w.WriteHeader(401);return}
  w.Write([]byte(`{"data":[{"id":"model"}]}`))
 }))
 defer model.Close()
 result,e:=probeForwardModel(model.URL+"/agent/v1","upstream");if e!=nil||!strings.Contains(result,"1 model(s)"){t.Fatal(result,e)}
 if _,e=probeForwardModel(model.URL+"/agent/v1","wrong");e==nil||!strings.Contains(e.Error(),"401"){t.Fatal("missing status",e)}
 if _,e=probeForwardModel(model.URL+"/wrong","upstream");e==nil||!strings.Contains(e.Error(),"404"){t.Fatal("missing status",e)}
}
