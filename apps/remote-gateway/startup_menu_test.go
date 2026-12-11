package main

import (
	"bytes"
	"errors"
	"path/filepath"
	"strings"
	"testing"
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
	c,start,err:=gatewayMenu(strings.NewReader("3\n70000\n5\n3\n54321\n1\n"),&out,defaultGatewayConfig(),file,lookup)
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
