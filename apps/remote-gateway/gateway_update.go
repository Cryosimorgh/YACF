package main

import (
 "context"
 "crypto/sha256"
 "encoding/hex"
 "encoding/json"
 "errors"
 "fmt"
 "io"
 "net/http"
 "net/url"
 "os"
 "os/exec"
 "path/filepath"
 "regexp"
 "runtime"
 "strconv"
 "strings"
 "time"
)

// Set by the release workflow. Source/development builds are never auto-replaced.
var gatewayVersion = "dev"
const gatewayReleaseAPI = "https://api.github.com/repos/Cryosimorgh/YACF/releases?per_page=100"
const gatewayUpdateLimit = 64 * 1024 * 1024
var gatewayTag = regexp.MustCompile("^remote-v([0-9]+)\\.([0-9]+)\\.([0-9]+)$")
var gatewayDigest = regexp.MustCompile("^[a-f0-9]{64}$")

type gatewayAsset struct {
 Name string
 BrowserDownloadURL string `json:"browser_download_url"`
 Digest string
 Size int64
}
type gatewayRelease struct {
 Tag string `json:"tag_name"`
 Draft bool
 Assets []gatewayAsset
}
type gatewayPendingUpdate struct {
 Tag string
 Name string
 Digest string
 Size int64
}
type gatewayUpdater struct {
 dir string
 client *http.Client
 api string
}

func gatewayBuildNumber(tag string) int64 {
 m:=gatewayTag.FindStringSubmatch(tag)
 if len(m)!=4{return 0}
 major,e:=strconv.ParseInt(m[1],10,64);if e!=nil{return 0}
 minor,e:=strconv.ParseInt(m[2],10,64);if e!=nil{return 0}
 patch,e:=strconv.ParseInt(m[3],10,64);if e!=nil{return 0}
 if major==1&&minor==0&&patch>0&&patch<=2100000000{return patch}
 if major<2||major>2100||minor>999||patch>999{return 0}
 n:=major*1000000+minor*1000+patch
 if n>2100000000{return 0}
 return n
}

func gatewayAssetName() string {
 if runtime.GOARCH!="amd64"{return ""}
 switch runtime.GOOS {
 case "windows":return "rimeforge-remote-gateway-windows-amd64.exe"
 case "linux":return "rimeforge-remote-gateway-linux-amd64"
 }
 return ""
}

func newGatewayUpdater(dir string) *gatewayUpdater {
 return &gatewayUpdater{dir:filepath.Join(dir,"gateway-updates"),api:gatewayReleaseAPI,client:&http.Client{
  Timeout:90*time.Second,
  CheckRedirect:func(req *http.Request,via []*http.Request)error{
   if len(via)>5||req.URL.Scheme!="https"||req.URL.User!=nil{return errors.New("unsafe update redirect")}
   host:=req.URL.Hostname()
   if host!="github.com"&&host!="api.github.com"&&host!="release-assets.githubusercontent.com"&&host!="objects.githubusercontent.com"{return errors.New("unexpected update redirect host")}
   return nil
  },
 }}
}

func selectGatewayUpdate(releases []gatewayRelease,current int64,name string)(gatewayRelease,gatewayAsset,bool) {
 var best gatewayRelease
 var asset gatewayAsset
 high:=current
 if name==""{return best,asset,false}
 for _,r:=range releases{
  n:=gatewayBuildNumber(r.Tag)
  if r.Draft||n<=high{continue}
  for _,a:=range r.Assets{
   digest:=strings.TrimPrefix(a.Digest,"sha256:")
   expected:="https://github.com/Cryosimorgh/YACF/releases/download/"+r.Tag+"/"+name
   if a.Name!=name||a.BrowserDownloadURL!=expected||!strings.HasPrefix(a.Digest,"sha256:")||!gatewayDigest.MatchString(digest)||a.Size<1||a.Size>gatewayUpdateLimit{continue}
   high=n;best=r;asset=a;break
  }
 }
 return best,asset,high>current
}

func(u *gatewayUpdater) request(ctx context.Context,endpoint string)(*http.Response,error){
 req,e:=http.NewRequestWithContext(ctx,http.MethodGet,endpoint,nil);if e!=nil{return nil,e}
 req.Header.Set("User-Agent","RimeForge-Gateway-Updater/"+gatewayVersion)
 res,e:=u.client.Do(req);if e!=nil{return nil,e}
 if res.StatusCode!=http.StatusOK{res.Body.Close();return nil,fmt.Errorf("update HTTP %d",res.StatusCode)}
 return res,nil
}

func verifyGatewayBinary(file,digest string,size int64)error{
 if !gatewayDigest.MatchString(digest)||size<1||size>gatewayUpdateLimit{return errors.New("invalid update metadata")}
 s,e:=os.Lstat(file);if e!=nil{return e}
 if !s.Mode().IsRegular()||s.Size()!=size{return errors.New("update binary size/type mismatch")}
 f,e:=os.Open(file);if e!=nil{return e};defer f.Close()
 h:=sha256.New();n,e:=io.Copy(h,io.LimitReader(f,gatewayUpdateLimit+1));if e!=nil{return e}
 if n!=size||hex.EncodeToString(h.Sum(nil))!=digest{return errors.New("update binary SHA-256 mismatch")}
 return nil
}

func(u *gatewayUpdater) binary(p gatewayPendingUpdate)string{return filepath.Join(u.dir,p.Tag,p.Name)}
func(u *gatewayUpdater) pending()(gatewayPendingUpdate,error){
 var p gatewayPendingUpdate
 f,e:=os.Open(filepath.Join(u.dir,"pending.json"));if e!=nil{return p,e};defer f.Close()
 b,e:=io.ReadAll(io.LimitReader(f,8193));if e!=nil{return p,e}
 if len(b)>8192{return p,errors.New("oversized update metadata")}
 if e=json.Unmarshal(b,&p);e!=nil{return p,e}
 if gatewayBuildNumber(p.Tag)==0||p.Name!=gatewayAssetName()||p.Name==""{return p,errors.New("invalid staged update")}
 return p,verifyGatewayBinary(u.binary(p),p.Digest,p.Size)
}

func(u *gatewayUpdater) checkAndStage(ctx context.Context)(string,error){
 current:=gatewayBuildNumber(gatewayVersion)
 if current==0{return "",errors.New("automatic updates require a numbered release build")}
 if gatewayAssetName()==""{return "",errors.New("unsupported platform")}
 staged:=""
 if p,e:=u.pending();e==nil&&gatewayBuildNumber(p.Tag)>current{current=gatewayBuildNumber(p.Tag);staged=p.Tag}
 res,e:=u.request(ctx,u.api);if e!=nil{return "",e}
 b,e:=io.ReadAll(io.LimitReader(res.Body,8*1024*1024+1));res.Body.Close();if e!=nil{return "",e}
 if len(b)>8*1024*1024{return "",errors.New("oversized release response")}
 var releases []gatewayRelease
 if e=json.Unmarshal(b,&releases);e!=nil{return "",e}
 r,a,ok:=selectGatewayUpdate(releases,current,gatewayAssetName());if !ok{return staged,nil}
 endpoint,e:=url.Parse(a.BrowserDownloadURL);if e!=nil||endpoint.Scheme!="https"||endpoint.Host!="github.com"{return "",errors.New("invalid asset URL")}
 p:=gatewayPendingUpdate{Tag:r.Tag,Name:a.Name,Digest:strings.TrimPrefix(a.Digest,"sha256:"),Size:a.Size}
 target:=u.binary(p)
 if e=os.MkdirAll(filepath.Dir(target),0700);e!=nil{return "",e}
 if verifyGatewayBinary(target,p.Digest,p.Size)!=nil{
  res,e=u.request(ctx,endpoint.String());if e!=nil{return "",e}
  defer res.Body.Close()
  f,e:=os.CreateTemp(filepath.Dir(target),"download-*");if e!=nil{return "",e}
  defer os.Remove(f.Name())
  n,copyErr:=io.Copy(f,io.LimitReader(res.Body,p.Size+1))
  closeErr:=f.Close()
  if copyErr!=nil{return "",copyErr};if closeErr!=nil{return "",closeErr};if n!=p.Size{return "",errors.New("download size mismatch")}
  if e=verifyGatewayBinary(f.Name(),p.Digest,p.Size);e!=nil{return "",e}
  if e=os.Chmod(f.Name(),0700);e!=nil{return "",e}
  if e=os.Rename(f.Name(),target);e!=nil{return "",e}
 }
 data,e:=json.Marshal(p);if e!=nil{return "",e}
 f,e:=os.CreateTemp(u.dir,"pending-*");if e!=nil{return "",e}
 defer os.Remove(f.Name())
 if _,e=f.Write(data);e!=nil{f.Close();return "",e};if e=f.Close();e!=nil{return "",e}
 if e=os.Rename(f.Name(),filepath.Join(u.dir,"pending.json"));e!=nil{return "",e}
 return p.Tag,nil
}

// Launch the verified versioned binary before binding any listener. Keep the
// original executable as a launcher and fallback, including on Windows.
func(u *gatewayUpdater) launchPending(startSaved bool)(bool,error){
 p,e:=u.pending()
 if os.IsNotExist(e){return false,nil};if e!=nil{return false,e}
 if gatewayBuildNumber(gatewayVersion)==0||gatewayBuildNumber(p.Tag)<=gatewayBuildNumber(gatewayVersion){return false,nil}
 ctx,cancel:=context.WithTimeout(context.Background(),10*time.Second)
 defer cancel()
 probe,e:=exec.CommandContext(ctx,u.binary(p),"--version").Output()
 if e!=nil||strings.TrimSpace(string(probe))!=p.Tag{return false,errors.New("downloaded gateway version probe failed")}
 cmd:=exec.Command(u.binary(p))
 cmd.Stdin=os.Stdin;cmd.Stdout=os.Stdout;cmd.Stderr=os.Stderr
 cmd.Env=os.Environ()
 if startSaved{cmd.Env=append(cmd.Env,"RIMEFORGE_GATEWAY_START_SAVED=1")}
 fmt.Println("Starting verified relay update",p.Tag)
 if e=cmd.Start();e!=nil{return false,e}
 // Parent stays attached to the terminal; only the updated process serves.
 if e=cmd.Wait();e!=nil{return true,fmt.Errorf("updated relay exited: %w",e)}
 return true,nil
}

// Check while there is no listener, so a fresh release can run immediately
// rather than forcing the user to start an old server and restart it again.
func(u *gatewayUpdater) checkBeforeStart(){
 fmt.Println("Checking relay updates (running version:",gatewayVersion+")...")
 ctx,cancel:=context.WithTimeout(context.Background(),90*time.Second)
 defer cancel()
 tag,e:=u.checkAndStage(ctx)
 if e!=nil{fmt.Println("Relay update check failed:",e,"— will use a previously verified update or the current build.");return}
 if tag==""{fmt.Println("Relay is up to date:",gatewayVersion)}else{fmt.Println("Verified relay update ready:",tag)}
}

func(u *gatewayUpdater) stagePeriodically(){
 for{
  ctx,cancel:=context.WithTimeout(context.Background(),3*time.Minute)
  tag,e:=u.checkAndStage(ctx);cancel()
  if e!=nil{fmt.Println("Relay update check:",e)}else if tag!=""{fmt.Println("Relay update staged:",tag,"— applies on next normal startup. Active connections unchanged.")}
  time.Sleep(6*time.Hour)
 }
}
