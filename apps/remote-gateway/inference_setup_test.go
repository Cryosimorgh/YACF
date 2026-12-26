package main

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestHostInvitationAndPersistentAccessKey(t *testing.T) {
	i := hostInvitation{"https://relay.example:8791",strings.Repeat("a",64),strings.Repeat("b",16),strings.Repeat("c",64),strings.Repeat("d",64)}
	invite,err:=encodeSetupKey(hostInvitePrefix,i)
	if err!=nil{t.Fatal(err)}
	setup,err:=makeHostSetup(invite,"localhost:8080/v1","",3,hostSetup{})
	if err!=nil{t.Fatal(err)}
	if setup.Target!="http://127.0.0.1:8080"||!localSecretPattern.MatchString(setup.EndToEndKey){t.Fatal("invalid normalization or generated key")}
	dir:=t.TempDir()
	if err=saveHostSetup(dir,setup);err!=nil{t.Fatal(err)}
	saved,err:=readHostSetup(dir)
	if err!=nil||saved!=setup{t.Fatal("setup did not persist",err)}
	restart,err:=makeHostSetup(invite,"127.0.0.1:8081","",2,saved)
	if err!=nil||restart.EndToEndKey!=setup.EndToEndKey{t.Fatal("restart invalidated client key",err)}
	key,err:=clientAccessKey(i.Relay,i.RelayFingerprint,i.Account,i.ClientToken,strings.Repeat("e",64),setup.EndToEndKey)
	if err!=nil{t.Fatal(err)}
	raw,err:=base64.RawURLEncoding.DecodeString(strings.TrimPrefix(key,accessKeyPrefix))
	if err!=nil{t.Fatal(err)}
	var client endpointConfig
	if err=json.Unmarshal(raw,&client);err!=nil{t.Fatal(err)}
	if client.Token!=i.ClientToken||client.EndToEndKey!=setup.EndToEndKey||client.HostFingerprint!=strings.Repeat("e",64)||strings.Contains(string(raw),i.HostToken){t.Fatal("invalid client credential or leaked host token")}
	if _,err=parseHostInvitation(key);err==nil{t.Fatal("client key accepted as host invitation")}
	if _,err=makeHostSetup(invite,"http://192.0.2.1:8080","",3,saved);err==nil{t.Fatal("non-loopback model target accepted")}
	i.HostToken=strings.Repeat("f",64)
	next,_:=encodeSetupKey(hostInvitePrefix,i)
	rotated,err:=makeHostSetup(next,setup.Target,"",3,saved)
	if err!=nil||rotated.EndToEndKey==setup.EndToEndKey{t.Fatal("new invitation reused private key",err)}
}

func TestManagedInferenceHostStartStopAndDiscover(t *testing.T) {
	reg,_:=newRegistry("")
	id,host,client,err:=reg.createTunnel("managed")
	if err!=nil{t.Fatal(err)}
	hub:=newTunnelHub(reg)
	defer hub.close()
	relay:=httptest.NewTLSServer(hub)
	defer relay.Close()
	sum:=sha256.Sum256(relay.Certificate().Raw)
	pin:=hex.EncodeToString(sum[:])
	model:=httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){
		if r.URL.Path!="/v1/models"||r.Header.Get("Authorization")!="Bearer private-model-key"{t.Error("unexpected model request");w.WriteHeader(400);return}
		w.Header().Set("Content-Type","application/json")
		w.Write([]byte(`{"data":[{"id":"test-model"}]}`))
	}))
	defer model.Close()
	inv:=hostInvitation{relay.URL,pin,id,host,client}
	code,_:=encodeSetupKey(hostInvitePrefix,inv)
	setup,err:=makeHostSetup(code,model.URL+"/v1","private-model-key",2,hostSetup{})
	if err!=nil{t.Fatal(err)}
	if err=checkHostModel(setup);err!=nil{t.Fatal(err)}
	running,key,err:=startInferenceHost(setup,t.TempDir(),"")
	if err!=nil{t.Fatal(err)}
	defer running.stop()
	raw,_:=base64.RawURLEncoding.DecodeString(strings.TrimPrefix(key,accessKeyPrefix))
	var c endpointConfig
	if err=json.Unmarshal(raw,&c);err!=nil{t.Fatal(err)}
	c.LocalAPIKey="local-client"
	proxy,err:=clientProxy(c)
	if err!=nil{t.Fatal(err)}
	local:=httptest.NewServer(proxy)
	defer local.Close()
	deadline:=time.Now().Add(5*time.Second)
	for {
		hub.mu.Lock()
		n:=len(hub.waiting[id])
		hub.mu.Unlock()
		if n>0{break}
		if time.Now().After(deadline){t.Fatal("host not online")}
		time.Sleep(10*time.Millisecond)
	}
	req,_:=http.NewRequest("GET",local.URL+"/v1/models",nil)
	req.Header.Set("Authorization","Bearer local-client")
	res,err:=(&http.Client{Timeout:5*time.Second}).Do(req)
	if err!=nil{t.Fatal(err)}
	defer res.Body.Close()
	if res.StatusCode!=200{t.Fatalf("model discovery failed: %d",res.StatusCode)}
}
