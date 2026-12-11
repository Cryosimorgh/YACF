package main

import (
 "crypto/sha256"
 "encoding/hex"
 "os"
 "path/filepath"
 "strings"
 "testing"
)

func TestSelectGatewayUpdate(t *testing.T){
 name:="rimeforge-remote-gateway-windows-amd64.exe"
 makeRelease:=func(tag string)gatewayRelease{
  return gatewayRelease{Tag:tag,Assets:[]gatewayAsset{{Name:name,BrowserDownloadURL:"https://github.com/Cryosimorgh/YACF/releases/download/"+tag+"/"+name,Digest:"sha256:"+strings.Repeat("a",64),Size:1024}}}
 }
 draft:=makeRelease("remote-v1.0.99");draft.Draft=true
 missingDigest:=makeRelease("remote-v1.0.98");missingDigest.Assets[0].Digest=""
 wrongOrigin:=makeRelease("remote-v1.0.97");wrongOrigin.Assets[0].BrowserDownloadURL="https://example.com/relay.exe"
 wrongArch:=makeRelease("remote-v1.0.96");wrongArch.Assets[0].Name="rimeforge-remote-gateway-linux-amd64"
 releases:=[]gatewayRelease{draft,makeRelease("remote-dev-v1.0.100"),missingDigest,wrongOrigin,wrongArch,makeRelease("remote-v1.0.4"),makeRelease("remote-v1.0.12"),makeRelease("remote-v1.0.9")}
 r,a,ok:=selectGatewayUpdate(releases,5,name)
 if !ok||r.Tag!="remote-v1.0.12"||a.Name!=name{t.Fatalf("unexpected selection: %+v %+v %t",r,a,ok)}
 if _,_,ok=selectGatewayUpdate(releases,12,name);ok{t.Fatal("should not reinstall or downgrade")}
 if _,_,ok=selectGatewayUpdate(releases,0,"");ok{t.Fatal("unsupported platform selected")}
}

func TestVerifyGatewayBinary(t *testing.T){
 data:=[]byte("example update fixture")
 sum:=sha256.Sum256(data)
 digest:=hex.EncodeToString(sum[:])
 file:=filepath.Join(t.TempDir(),"gateway")
 if err:=os.WriteFile(file,data,0600);err!=nil{t.Fatal(err)}
 if err:=verifyGatewayBinary(file,digest,int64(len(data)));err!=nil{t.Fatal(err)}
 if err:=verifyGatewayBinary(file,digest,int64(len(data)+1));err==nil{t.Fatal("accepted wrong size")}
 if err:=verifyGatewayBinary(file,strings.Repeat("0",64),int64(len(data)));err==nil{t.Fatal("accepted wrong digest")}
 if err:=verifyGatewayBinary(file,digest,gatewayUpdateLimit+1);err==nil{t.Fatal("accepted oversized asset")}
 if err:=os.WriteFile(file,[]byte(strings.Repeat("x",len(data))),0600);err!=nil{t.Fatal(err)}
 if err:=verifyGatewayBinary(file,digest,int64(len(data)));err==nil{t.Fatal("accepted tampering")}
}

func TestGatewayAutoUpdateConfig(t *testing.T){
 c:=defaultGatewayConfig()
 if c.AutoUpdate{t.Fatal("auto-update must be opt-in")}
 c.AutoUpdate=true
 file:=filepath.Join(t.TempDir(),"gateway-settings.json")
 if e:=saveGatewayConfig(file,c);e!=nil{t.Fatal(e)}
 saved,e:=readGatewayConfig(file)
 if e!=nil||!saved.AutoUpdate{t.Fatalf("update preference was not persisted: %v %v",saved,e)}
}
