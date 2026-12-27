package main

import (
 "crypto/subtle"
 "encoding/json"
 "errors"
 "fmt"
 "io"
 "net"
 "net/http"
 "strings"
 "time"
)

func (r *registry) account(id string) (registryAccount,bool) {
 r.mu.Lock();defer r.mu.Unlock()
 a,ok:=r.data.Accounts[id];return a,ok
}
func (r *registry) current(id string, revision uint64) bool {
 a,ok:=r.account(id);return ok&&a.Enabled&&a.Revision==revision
}
func (r *registry) tunnelRevision(id,secret,role string)(uint64,bool){
 a,ok:=r.account(id)
 if !ok||!a.Enabled||a.Kind!="tunnel"||!localSecretPattern.MatchString(secret){return 0,false}
 hash:=a.ClientHash
 if role=="host"{hash=a.HostHash}
 return a.Revision, subtle.ConstantTimeCompare([]byte(digestSecret(secret)),[]byte(hash))==1
}
func (r *registry) editAccount(id,name,target,apiKey string,clearKey bool)error{
 name=strings.TrimSpace(name)
 if name==""||len(name)>80||strings.ContainsAny(apiKey,"\r\n"){return errors.New("enter a valid account name and model key")}
 r.mu.Lock();defer r.mu.Unlock()
 a,ok:=r.data.Accounts[id]
 if !ok{return errors.New("select an existing account")}
 old:=a
 a.Name=name
 if a.Kind=="forward"{
  u,err:=forwardTarget(target);if err!=nil{return err}
  a.Target=u.String()
  if clearKey {a.ModelAPIKey=""} else if apiKey!=""{a.ModelAPIKey=apiKey}
  if a.Target!=old.Target||a.ModelAPIKey!=old.ModelAPIKey{a.Revision++}
 }
 r.data.Accounts[id]=a
 if err:=r.saveLocked();err!=nil{r.data.Accounts[id]=old;return err}
 return nil
}
func (r *registry) deleteAccount(id string)error{
 r.mu.Lock();defer r.mu.Unlock()
 a,ok:=r.data.Accounts[id];if !ok{return errors.New("select an existing account")}
 if a.Kind=="workstation"{
  if r.data.DeletedWorkstations==nil{r.data.DeletedWorkstations=map[string]bool{}}
  if len(r.data.DeletedWorkstations)>=4096{return errors.New("deleted workstation registry limit reached; disable this account instead")}
  r.data.DeletedWorkstations[id]=true
 }
 delete(r.data.Accounts,id)
 if err:=r.saveLocked();err!=nil{
  r.data.Accounts[id]=a
  if a.Kind=="workstation"{delete(r.data.DeletedWorkstations,id)}
  return err
 }
 return nil
}
// Returns a one-time new forward key or two tunnel tokens. Workstation credentials
// originate in the extension; they must be re-paired there rather than rotated here.
func (r *registry) rotateAccount(id,pin string)(key,host,client string,err error){
 if !localSecretPattern.MatchString(pin){return "","","",errors.New("invalid relay certificate")}
 first,e:=randomSecret();if e!=nil{return "","","",e}
 second,e:=randomSecret();if e!=nil{return "","","",e}
 r.mu.Lock();defer r.mu.Unlock()
 a,ok:=r.data.Accounts[id];if !ok{return "","","",errors.New("select an existing account")}
 old:=a
 switch a.Kind{
 case "forward":
  key=forwardPrefix+pin+"."+id+"."+first
  a.ClientHash=digestSecret(key)
 case "tunnel":
  host,client=first,second
  a.HostHash,a.ClientHash=digestSecret(host),digestSecret(client)
 default:return "","","",errors.New("workstation credentials are managed by the extension; re-pair that workstation")
 }
 a.Revision++
 r.data.Accounts[id]=a
 if e=r.saveLocked();e!=nil{r.data.Accounts[id]=old;return "","","",e}
 return key,host,client,nil
}

// A local, read-only probe using the same upstream URL and bearer authentication
// as forwarding. Do not expose response bodies, upstream keys or redirect URLs.
func probeForwardModel(target,apiKey string)(string,error){
 u,err:=forwardTarget(target);if err!=nil{return "",err}
 u.Path+="/models"
 req,err:=http.NewRequest(http.MethodGet,u.String(),nil);if err!=nil{return "",errors.New("invalid model discovery URL")}
 if apiKey!=""{req.Header.Set("Authorization","Bearer "+apiKey)}
 req.Header.Set("Accept","application/json")
 tr:=&http.Transport{Proxy:nil,DialContext:(&net.Dialer{Timeout:5*time.Second}).DialContext,TLSHandshakeTimeout:5*time.Second}
 defer tr.CloseIdleConnections()
 client:=&http.Client{Transport:tr,Timeout:10*time.Second,CheckRedirect:func(*http.Request,[]*http.Request)error{return http.ErrUseLastResponse}}
 res,err:=client.Do(req);if err!=nil{return "",errors.New("Cannot reach model API from relay (network, TLS or timeout). Check the model address and port.")}
 defer res.Body.Close()
 if res.StatusCode!=200{return "",fmt.Errorf("Model API returned HTTP %d for /models. Check its base URL and API key.",res.StatusCode)}
 raw,err:=io.ReadAll(io.LimitReader(res.Body,2*1024*1024+1))
 if err!=nil||len(raw)>2*1024*1024{return "",errors.New("Model list unreadable or larger than 2 MiB")}
 var list struct{Data []struct{ID string}}
 if json.Unmarshal(raw,&list)!=nil||list.Data==nil{return "",errors.New("Model API did not return an OpenAI-compatible model list")}
 var ids []string
 for _,m:=range list.Data{if m.ID!=""{ids=append(ids,safeLabel(m.ID))}}
 if len(ids)==0{return "",errors.New("Model API returned no model IDs")}
 count:=len(ids);if count>10{ids=ids[:10]}
 return fmt.Sprintf("Model API reachable: HTTP 200. %d model(s) found.\r\n%s",count,strings.Join(ids,"\r\n")),nil
}
