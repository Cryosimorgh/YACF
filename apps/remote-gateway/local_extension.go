package main

import (
 "net"
 "net/http"
 "net/url"
 "strings"
)

// The mobile endpoint comes from the actual bound interface or explicit
// advertised configuration, never an untrusted request Host header.
func relayMobileEndpoint(addr net.Addr, advertised string, useActual bool) string {
 if useActual {advertised=addr.String()}
 if advertised=="" {return ""}
 u,e:=url.Parse("https://"+advertised)
 if e!=nil||u.Hostname()==""||u.User!=nil||u.Path!=""||u.RawQuery!=""||u.Fragment!=""{return ""}
 if strings.EqualFold(u.Hostname(),"localhost"){return ""}
 if ip:=net.ParseIP(u.Hostname());ip!=nil&&(ip.IsUnspecified()||ip.IsLoopback()){return ""}
 if u.Port()==""{
  _,port,e:=net.SplitHostPort(addr.String());if e!=nil{return ""}
  u.Host=net.JoinHostPort(u.Hostname(),port)
 }
 if u.Port()=="0"{return ""}
 return u.String()
}

// Reuse exactly the same registry and TLS identity, not a second relay.
// Advertise the phone endpoint only on the loopback listener. Mobile
// credential verification during registration continues to use /projects.
func localExtensionHandler(relay http.Handler, mobileEndpoint string) http.Handler {
 return http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){
  if r.Method==http.MethodGet&&r.URL.Path=="/health"{
   write(w,200,map[string]any{"service":"rimeforge-relay","pairingVersion":1,"registration":true,"localExtension":true,"mobileEndpoint":mobileEndpoint})
   return
  }
  relay.ServeHTTP(w,r)
 })
}
