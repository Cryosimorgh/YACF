package main

import (
 "context"
 "crypto/sha256"
 "encoding/hex"
 "io"
 "net/http"
 "net/http/httptest"
 "path/filepath"
 "strings"
 "testing"
 "time"
)

func TestForwardAccountsAndStreaming(t *testing.T) {
 model := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){
  if r.Header.Get("Authorization")!="Bearer upstream-only" || r.Header.Get("Cookie")!="" || r.Header.Get("X-Forwarded-For")!="" {t.Error("credential isolation failed")}
  if r.URL.Path=="/custom/models" {w.Write([]byte(`{"data":[{"id":"private"}]}`));return}
  if r.URL.Path!="/custom/chat/completions" {t.Error("unexpected upstream route")}
  w.Header().Set("Content-Type","text/event-stream")
  w.Write([]byte("data: reasoning\n\n"));w.(http.Flusher).Flush()
  select {case <-r.Context().Done():return;case <-time.After(100*time.Millisecond):}
  w.Write([]byte("data: tool_calls\n\ndata: [DONE]\n\n"))
 }))
 defer model.Close()
 file:=filepath.Join(t.TempDir(),"registry.json")
 reg,_:=newRegistry(file)
 relay:=newWorkstationRelay(10,1000,1000)
 relay.registry=reg
 relay.forward=newForwardHub(reg)
 defer relay.forward.close()
 server:=httptest.NewUnstartedServer(relay)
 server.Config.WriteTimeout=20*time.Millisecond
 server.StartTLS()
 defer server.Close()
 sum:=sha256.Sum256(server.Certificate().Raw)
 pin:=hex.EncodeToString(sum[:])
 id,key,err:=reg.createForward("remote",model.URL+"/custom","upstream-only",pin)
 if err!=nil {t.Fatal(err)}
 if strings.Contains(key,"upstream-only") {t.Fatal("upstream key leaked")}
 persisted,err:=newRegistry(file)
 if err!=nil {t.Fatal(err)}
 if a,ok:=persisted.forwardAuth(key);!ok||a.Target!=model.URL+"/custom"||a.ModelAPIKey!="upstream-only" {t.Fatal("account not persisted")}
 request:=func(ctx context.Context,method,path,credential string)*http.Response{
  t.Helper()
  req,err:=http.NewRequestWithContext(ctx,method,server.URL+path,strings.NewReader("{}"))
  if err!=nil{t.Fatal(err)}
  req.Header.Set("Authorization","Bearer "+credential)
  req.Header.Set("Cookie","secret")
  req.Header.Set("X-Forwarded-For","1.2.3.4")
  res,err:=server.Client().Do(req)
  if err!=nil{t.Fatal(err)}
  return res
 }
 check:=func(path,key string,status int){
  t.Helper()
  res:=request(context.Background(),"GET",path,key)
  defer res.Body.Close()
  if res.StatusCode!=status {t.Fatalf("%s: got %d want %d",path,res.StatusCode,status)}
 }
 check("/v1/models",key,200)
 check("/v1/models","wrong",403)
 check("/v1/admin",key,404)
 check("/v1/models?url=http://elsewhere",key,404)
 res:=request(context.Background(),"POST","/v1/chat/completions",key)
 body,err:=io.ReadAll(res.Body);res.Body.Close()
 if err!=nil||!strings.Contains(string(body),"[DONE]"){t.Fatalf("stream cut off: %s %v",body,err)}
 if err=reg.setEnabled(id,false);err!=nil{t.Fatal(err)}
 check("/v1/models",key,403)
 if err=reg.setEnabled(id,true);err!=nil{t.Fatal(err)}
 if err=reg.blacklist("127.0.0.1",true);err!=nil{t.Fatal(err)}
 check("/v1/models",key,403)
}
func TestForwardTarget(t *testing.T){
 for _,bad:=range []string{"file:///private","http://user:pass@model:8000","http://model:8000/v1?target=other","http://model:8000/v1#secret"}{
  if _,err:=forwardTarget(bad);err==nil{t.Fatalf("accepted %s",bad)}
 }
 for _,ok:=range []string{"192.168.1.5:8080","https://model.example/v1","http://model:8000/custom"} {
  if _,err:=forwardTarget(ok);err!=nil{t.Fatal(err)}
 }
}
