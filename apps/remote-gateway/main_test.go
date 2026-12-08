package main
import("testing";"net/http/httptest";"net/http";"strings";"encoding/json")
func req(t *testing.T,h http.Handler,method,path,token,body string,status int)*httptest.ResponseRecorder{
 t.Helper();r:=httptest.NewRequest(method,path,strings.NewReader(body));r.Header.Set("Authorization","Bearer "+token);w:=httptest.NewRecorder();h.ServeHTTP(w,r);if w.Code!=status{t.Fatalf("%s %s: got %d want %d: %s",method,path,w.Code,status,w.Body.String())};return w
}
func TestRoutingAndStall(t *testing.T){
 old:=now;defer func(){now=old}();var clock int64=100000;now=func()int64{return clock}
 g:=newGateway("desk","phone",120000,90000)
 id:="11111111-1111-1111-1111-111111111111";cid:="22222222-2222-2222-2222-222222222222"
 s:=`{"id":"`+id+`","project":"Demo","taskId":"task","phase":"streaming","running":true,"ready":true}`
 req(t,g.mobile(),"GET","/projects","desk","",401)
 req(t,g.desktop(),"POST","/desktop/poll","desk",s,200)
 clock+=121000;req(t,g.desktop(),"POST","/desktop/poll","desk",s,200)
 w:=req(t,g.mobile(),"GET","/projects","phone","",200);if !strings.Contains(w.Body.String(),"possibly_stalled"){t.Fatal(w.Body.String())}
 cmd:=`{"id":"`+cid+`","projectId":"`+id+`","taskId":"task","action":"stop"}`
 req(t,g.mobile(),"POST","/commands","phone",cmd,202)
 req(t,g.mobile(),"POST","/commands","phone",cmd,200)
 w=req(t,g.desktop(),"POST","/desktop/poll","desk",s,200);if !strings.Contains(w.Body.String(),cid){t.Fatal(w.Body.String())}
 w=req(t,g.desktop(),"POST","/desktop/poll","desk",s,200);if strings.Contains(w.Body.String(),cid){t.Fatal("command delivered twice")}
 req(t,g.desktop(),"POST","/desktop/result","desk",`{"id":"`+id+`","commandId":"`+cid+`"}`,200)
 clock+=1000
 s=`{"id":"`+id+`","project":"Demo","taskId":"task","phase":"completed","focused":true}`
 req(t,g.desktop(),"POST","/desktop/poll","desk",s,200)
 w=req(t,g.mobile(),"GET","/projects","phone","",200);var p []project;if err:=json.Unmarshal(w.Body.Bytes(),&p);err!=nil||len(p[0].Alerts)!=0{t.Fatal(w.Body.String())}
 clock+=91000;req(t,g.desktop(),"POST","/desktop/poll","desk",s,200)
 w=req(t,g.mobile(),"GET","/projects","phone","",200);if err:=json.Unmarshal(w.Body.Bytes(),&p);err!=nil||len(p[0].Alerts)!=1{t.Fatal(w.Body.String())}
}
