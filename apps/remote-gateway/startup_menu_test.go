package main

import (
	"bytes"
	"errors"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestGatewayMenuSavesPortAndMode(t *testing.T) {
	file:=filepath.Join(t.TempDir(),"gateway-settings.json")
	var out bytes.Buffer
	c,start,err:=gatewayMenu(strings.NewReader("3\n0\n2\n2\n1\n"),&out,defaultGatewayConfig(),file,func()(string,error){return "203.0.113.7",nil})
	if err!=nil||!start {t.Fatalf("start=%v err=%v",start,err)}
	if c.Mode!="overlay"||c.Listen!="0.0.0.0:0"{t.Fatalf("unexpected config: %+v",c)}
	saved,err:=readGatewayConfig(file)
	if err!=nil||saved!=c{t.Fatalf("saved config: %+v, %v",saved,err)}
	if !strings.Contains(out.String(),"203.0.113.7"){t.Fatal("public IP not displayed")}
}

func TestGatewayMenuRejectsInvalidPortAndRefreshesIP(t *testing.T) {
	file:=filepath.Join(t.TempDir(),"gateway-settings.json")
	var out bytes.Buffer
	calls:=0
	lookup:=func()(string,error){
		calls++
		if calls==1{return "",errors.New("lookup failed")}
		return "203.0.113.9",nil
	}
	config:=defaultGatewayConfig();config.RetryAttempts=1
	c,start,err:=gatewayMenu(strings.NewReader("3\n70000\nr\n3\n54321\n1\n"),&out,config,file,lookup)
	if err!=nil||!start||c.Listen!="0.0.0.0:54321"||calls!=2{t.Fatalf("config=%+v start=%v err=%v calls=%d",c,start,err,calls)}
	for _,s:=range []string{"Invalid port","lookup failed","203.0.113.9"}{if !strings.Contains(out.String(),s){t.Errorf("missing %q",s)}}
}

func TestGatewayMenuExitWithoutStarting(t *testing.T) {
	for _,input:=range []string{"0\n",""} {
		file:=filepath.Join(t.TempDir(),"gateway-settings.json")
		_,start,err:=gatewayMenu(strings.NewReader(input),&bytes.Buffer{},defaultGatewayConfig(),file,func()(string,error){return "",errors.New("offline")})
		if err!=nil||start{t.Fatalf("input=%q start=%v err=%v",input,start,err)}
	}
}

func TestGatewayMenuOverwritesSavedSettings(t *testing.T) {
	file:=filepath.Join(t.TempDir(),"gateway-settings.json")
	c:=defaultGatewayConfig()
	if err:=saveGatewayConfig(file,c);err!=nil{t.Fatal(err)}
	c.Listen="127.0.0.1:12345"
	if err:=saveGatewayConfig(file,c);err!=nil{t.Fatal(err)}
	saved,err:=readGatewayConfig(file)
	if err!=nil||saved!=c{t.Fatalf("saved=%+v err=%v",saved,err)}
}

func TestRetryGatewayBounded(t *testing.T) {
 c:=defaultGatewayConfig()
 var out bytes.Buffer
 calls,sleeps:=0,0
 value,err:=retryGateway(c,&out,func()(string,error){
  calls++;if calls<3{return "",errors.New("temporary failure")};return "ok",nil
 },func(delay time.Duration){sleeps++;if delay!=time.Second{t.Errorf("delay %v",delay)}})
 if value!="ok"||err!=nil||calls!=3||sleeps!=2{t.Fatalf("value=%q err=%v calls=%d sleeps=%d",value,err,calls,sleeps)}
 calls=0
 _,err=retryGateway(c,&out,func()(string,error){calls++;return "",errors.New("offline")},func(time.Duration){})
 if err==nil||calls!=3{t.Fatalf("unbounded retry: %d %v",calls,err)}
}


func TestDefaultNoRouterMode(t *testing.T) {
 c:=defaultGatewayConfig()
 if c.Mode!="overlay"||c.Listen!="0.0.0.0:8789"{t.Fatalf("expected stable no-router default: %+v",c)}
 var out bytes.Buffer
 file:=filepath.Join(t.TempDir(),"gateway-settings.json")
 c,start,err:=gatewayMenu(strings.NewReader("1\n"),&out,c,file,func()(string,error){return "203.0.113.7",nil})
 if err!=nil||!start||c.Mode!="overlay"{t.Fatalf("default start: %+v %v %v",c,start,err)}
 if !strings.Contains(out.String(),"No router changes")||!strings.Contains(out.String(),"Tailscale interface"){t.Fatalf("mode not clearly identified: %s",out.String())}
}

func TestLANListenRejectsPublicAndLoopback(t *testing.T) {
 for _,addr:=range []string{"203.0.113.10:8789","127.0.0.1:8789","100.100.1.1:8789","example.com:8789"}{
  if _,err:=lanListenAddress(addr);err==nil{t.Errorf("LAN accepted %s",addr)}
 }
 if got,err:=lanListenAddress("192.168.1.10:8789");err!=nil||got!="192.168.1.10:8789"{t.Fatalf("LAN bind: %q %v",got,err)}
}
