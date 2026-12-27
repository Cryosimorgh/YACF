package main

import (
 "bytes"
 "compress/gzip"
 "io"
 "net/http"
 "net/http/httptest"
 "os"
 "path/filepath"
 "strconv"
 "strings"
 "testing"
)

func compressedBody(t *testing.T,body []byte) []byte{
 t.Helper()
 var b bytes.Buffer
 gz:=gzip.NewWriter(&b)
 if _,err:=gz.Write(body);err!=nil{t.Fatal(err)}
 if err:=gz.Close();err!=nil{t.Fatal(err)}
 return b.Bytes()
}

func TestPrepareInferenceBodyExactLength(t *testing.T){
 dir:=t.TempDir()
 t.Setenv("TMPDIR",dir)
 t.Setenv("TEMP",dir)
 t.Setenv("TMP",dir)
 for _,size:=range []int{0,128,2*inferenceMemoryBody}{
  for _,encoding:=range []string{"","gzip"}{
   t.Run(strconv.Itoa(size)+"/"+encoding,func(t *testing.T){
    body:=bytes.Repeat([]byte("x"),size)
    wire:=body
    if encoding=="gzip"{wire=compressedBody(t,body)}
    req:=httptest.NewRequest(http.MethodPost,"/v1/chat/completions",bytes.NewReader(wire))
    req.ContentLength=-1
    req.TransferEncoding=[]string{"chunked"}
    req.Header.Set("Transfer-Encoding","chunked")
    req.Header.Set("Content-Encoding",encoding)
    req.Trailer=http.Header{"X-Trailer":[]string{"unexpected"}}
    w:=httptest.NewRecorder()
    cleanup,ok:=prepareInferenceBody(w,req,maxInferenceBody)
    if !ok{t.Fatalf("request rejected: %d %s",w.Code,w.Body.String())}
    defer cleanup()
    if req.ContentLength!=int64(size)||req.Header.Get("Content-Length")!=strconv.Itoa(size)||len(req.TransferEncoding)!=0||req.Trailer!=nil||req.Header.Get("Content-Encoding")!=""||req.Header.Get("Transfer-Encoding")!=""{
     t.Fatal("incorrect normalized request length or encoding")
    }
    if size>inferenceMemoryBody{if _,ok:=req.Body.(*inferenceSpool);!ok{t.Fatal("large body not spooled")}}
    got,err:=io.ReadAll(req.Body)
    if err!=nil||!bytes.Equal(got,body){t.Fatalf("payload mismatch: %v",err)}
    cleanup()
    files,err:=filepath.Glob(filepath.Join(dir,"rimeforge-inference-*"))
    if err!=nil||len(files)!=0{t.Fatalf("temporary file not removed: %v",files)}
   })
  }
 }
}

func TestPrepareInferenceBodyRejectsInvalid(t *testing.T){
 valid:=compressedBody(t,[]byte(strings.Repeat("a",2000)))
 malformed:=append([]byte(nil),valid...)
 malformed[len(malformed)-1]^=0xff
 for _,tc:=range []struct{label,encoding string;wire []byte;limit int64;status int}{
  {"raw too large","",bytes.Repeat([]byte("a"),2000),1024,413},
  {"decoded too large","gzip",valid,1024,413},
  {"bad gzip checksum","gzip",malformed,maxInferenceBody,400},
  {"bad gzip header","gzip",[]byte("bad"),maxInferenceBody,400},
  {"unsupported","br",[]byte("bad"),maxInferenceBody,415},
 }{
  t.Run(tc.label,func(t *testing.T){
   req:=httptest.NewRequest(http.MethodPost,"/v1/chat/completions",bytes.NewReader(tc.wire))
   req.ContentLength=-1
   req.Header.Set("Content-Encoding",tc.encoding)
   w:=httptest.NewRecorder()
   cleanup,ok:=prepareInferenceBody(w,req,tc.limit);defer cleanup()
   if ok||w.Code!=tc.status{t.Fatalf("got ok=%t HTTP %d, want %d",ok,w.Code,tc.status)}
  })
 }
}

func TestInferenceSpoolCleanupOnClose(t *testing.T){
 f,err:=os.CreateTemp(t.TempDir(),"body-*")
 if err!=nil{t.Fatal(err)}
 s:=&inferenceSpool{File:f,path:f.Name()}
 if err=s.Close();err!=nil{t.Fatal(err)}
 if err=s.Close();err!=nil{t.Fatal(err)}
 if _,err=os.Stat(s.path);!os.IsNotExist(err){t.Fatal("spool remains on disk")}
}
