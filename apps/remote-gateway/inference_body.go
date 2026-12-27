package main

import (
 "bytes"
 "compress/gzip"
 "errors"
 "io"
 "net/http"
 "os"
 "strconv"
 "sync"
)

const inferenceMemoryBody = 1 << 20

// Spool larger decoded requests to a private temporary file rather than hold
// up to 64 MiB per concurrent request in memory. Close removes the spool on
// normal completion, upstream error or cancellation.
type inferenceSpool struct {
 *os.File
 path string
 once sync.Once
 closeErr error
}

func (s *inferenceSpool) Close() error {
 s.once.Do(func(){s.closeErr=s.File.Close();if s.path!=""{_ = os.Remove(s.path)}})
 return s.closeErr
}

// Model servers may require Content-Length even though HTTP/1.1 supports
// chunked uploads. Fully decode and validate the bounded body before handing
// it to the upstream HTTP transport. Response streaming is unaffected.
func prepareInferenceBody(w http.ResponseWriter, r *http.Request, limit int64) (func(), bool) {
 noop := func(){}
 encoding := r.Header.Get("Content-Encoding")
 if encoding != "" && encoding != "gzip" {
  problem(w,415,"Unsupported content encoding")
  return noop,false
 }
 if r.ContentLength > limit {
  problem(w,413,"Inference request exceeds size limit")
  return noop,false
 }
 if r.Body == nil || r.Body == http.NoBody {
  if encoding == "gzip" {
   problem(w,400,"Invalid gzip body")
   return noop,false
  }
  r.Body=http.NoBody
  r.ContentLength=0
  r.TransferEncoding=nil
  r.Trailer=nil
  r.GetBody=nil
  r.Header.Del("Transfer-Encoding")
  r.Header.Del("Trailer")
  if r.Method==http.MethodPost{r.Header.Set("Content-Length","0")}else{r.Header.Del("Content-Length")}
  return noop,true
 }
 raw := http.MaxBytesReader(w,r.Body,limit)
 defer raw.Close()
 var source io.Reader=raw
 if encoding == "gzip" {
  gz,err:=gzip.NewReader(raw)
  if err!=nil {
   inferenceBodyError(w,err)
   return noop,false
  }
  defer gz.Close()
  decoded:=http.MaxBytesReader(w,gz,limit)
  source=decoded
 }
 // The initial memory buffer never exceeds 1 MiB plus one byte.
 var prefix bytes.Buffer
 n,err:=io.CopyN(&prefix,source,inferenceMemoryBody+1)
 if err!=nil && !errors.Is(err,io.EOF) {
  inferenceBodyError(w,err)
  return noop,false
 }
 var body io.ReadCloser
 total:=n
 if n<=inferenceMemoryBody {
  body=io.NopCloser(bytes.NewReader(prefix.Bytes()))
 } else {
  f,e:=os.CreateTemp("","rimeforge-inference-*")
  if e!=nil {problem(w,503,"Cannot stage inference request");return noop,false}
  spool:=&inferenceSpool{File:f,path:f.Name()}
  // On systems that support unlinking an open file this also prevents
  // plaintext remnants if the relay process exits unexpectedly.
  if os.Remove(spool.path)==nil{spool.path=""}
  if _,e=prefix.WriteTo(f);e!=nil{spool.Close();problem(w,503,"Cannot stage inference request");return noop,false}
  copied,e:=io.Copy(f,source)
  if e!=nil{spool.Close();inferenceBodyError(w,e);return noop,false}
  total+=copied
  if _,e=f.Seek(0,io.SeekStart);e!=nil{spool.Close();problem(w,503,"Cannot stage inference request");return noop,false}
  body=spool
 }
 if r.Context().Err()!=nil {body.Close();problem(w,503,"Inference request cancelled");return noop,false}
 if total==0 {body.Close();body=http.NoBody}
 r.Body=body
 r.GetBody=nil
 r.ContentLength=total
 r.TransferEncoding=nil
 r.Trailer=nil
 r.Header.Del("Content-Encoding")
 r.Header.Del("Transfer-Encoding")
 r.Header.Del("Trailer")
 r.Header.Set("Content-Length",strconv.FormatInt(total,10))
 return func(){body.Close()},true
}

func inferenceBodyError(w http.ResponseWriter,err error){
 var tooLarge *http.MaxBytesError
 var pathError *os.PathError
 switch {
 case errors.As(err,&tooLarge):
  problem(w,413,"Inference request exceeds size limit")
 case errors.As(err,&pathError):
  problem(w,503,"Cannot stage inference request")
 default:
  problem(w,400,"Invalid or incomplete inference request body")
 }
}
