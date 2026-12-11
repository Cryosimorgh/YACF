package main

import (
 "encoding/json"
 "net"
 "net/http"
 "net/http/httptest"
 "testing"
)

func TestRelayMobileEndpoint(t *testing.T){
 addr:=&net.TCPAddr{IP:net.ParseIP("100.101.102.103"),Port:53569}
 for _,tc:=range []struct{advertised string;actual bool;want string}{
  {"",true,"https://100.101.102.103:53569"},
  {"relay.example.com:443",false,"https://relay.example.com:443"},
  {"relay.example.com",false,"https://relay.example.com:53569"},
  {"",false,""},
  {"127.0.0.1:8791",false,""},
  {"0.0.0.0:8791",false,""},
  {"localhost:8791",false,""},
  {"relay.example.com:0",false,""},
 }{
  if got:=relayMobileEndpoint(addr,tc.advertised,tc.actual);got!=tc.want{t.Errorf("endpoint(%q,%t)=%q want %q",tc.advertised,tc.actual,got,tc.want)}
 }
}
func TestLocalExtensionHealthAndSharedRegistry(t *testing.T){
 relay:=newWorkstationRelay(5,120000,90000)
 local:=localExtensionHandler(relay,"https://100.101.102.103:53569")
 rr:=httptest.NewRecorder()
 local.ServeHTTP(rr,httptest.NewRequest("GET","https://127.0.0.1:8791/health",nil))
 var info map[string]any
 if err:=json.Unmarshal(rr.Body.Bytes(),&info);err!=nil{t.Fatal(err)}
 if rr.Code!=200||info["localExtension"]!=true||info["mobileEndpoint"]!="https://100.101.102.103:53569"{t.Fatalf("bad health: %d %v",rr.Code,info)}
 rr=httptest.NewRecorder()
 relay.ServeHTTP(rr,httptest.NewRequest("GET","https://100.101.102.103:53569/health",nil))
 info=map[string]any{}
 if err:=json.Unmarshal(rr.Body.Bytes(),&info);err!=nil{t.Fatal(err)}
 if _,ok:=info["mobileEndpoint"];ok{t.Fatal("public health must not expose local metadata")}
 rr=httptest.NewRecorder()
 local.ServeHTTP(rr,httptest.NewRequest(http.MethodGet,"https://127.0.0.1:8791/projects",nil))
 if rr.Code!=http.StatusUnauthorized{t.Fatalf("local endpoint bypassed auth: %d",rr.Code)}
}
func TestFixedExtensionPortConfig(t *testing.T){
 c:=defaultGatewayConfig()
 if c.LocalExtensionPort!=8791{t.Fatal("unexpected extension port")}
 c.Mode="relay"
 c.Listen="0.0.0.0:8791"
 if c.validate()==nil{t.Fatal("accepted conflicting wildcard listener")}
 c.LocalExtensionPort=0
 if err:=c.validate();err!=nil{t.Fatal(err)}
}
