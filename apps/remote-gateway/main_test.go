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
 // Maintain heartbeats while simulating a stalled task; a 121s gap expires the registration.
 for i:=0;i<12;i++{clock+=10000;req(t,g.desktop(),"POST","/desktop/poll","desk",s,200)}
 clock+=1000;req(t,g.desktop(),"POST","/desktop/poll","desk",s,200)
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

func TestCompletionAcknowledgement(t *testing.T) {
 old:=now;defer func(){now=old}();var clock int64=100000;now=func()int64{return clock}
 g:=newGateway("desk","phone",120000,90000)
 id:="11111111-1111-1111-1111-111111111111"
 poll:=func(phase string,focused bool){
  s:=snapshot{ID:id,Project:"Demo",TaskID:"task",Phase:phase,Focused:focused,Running:phase=="streaming"}
  body,err:=json.Marshal(s);if err!=nil{t.Fatal(err)}
  req(t,g.desktop(),"POST","/desktop/poll","desk",string(body),200)
 }
 get:=func()project{
  w:=req(t,g.mobile(),"GET","/projects","phone","",200)
  var p []project;if err:=json.Unmarshal(w.Body.Bytes(),&p);err!=nil||len(p)!=1{t.Fatal(w.Body.String())};return p[0]
 }
 poll("streaming",false);clock+=1000;poll("completed",false)
 p:=get();if len(p.Alerts)!=1||p.CompletionID==""{t.Fatalf("background completion should alert immediately: %+v",p)}
 clock+=1000;poll("completed",true);if p=get();len(p.Alerts)!=0{t.Fatal("returning to an existing result should acknowledge it")}
 clock+=1000;poll("streaming",true);clock+=1000;poll("completed",true)
 p=get();if len(p.Alerts)!=0||p.CompletionID==""{t.Fatal("new foreground completion should have a grace period")}
 ack,_:=json.Marshal(map[string]string{"projectId":id,"alertId":p.CompletionID})
 req(t,g.mobile(),"POST","/ack","phone",string(ack),200)
 clock+=91000;poll("completed",true);if p=get();len(p.Alerts)!=0{t.Fatal("explicit acknowledgement must suppress delayed alert")}
}

func TestRelayTenantIsolation(t *testing.T){
 a:=newGateway("desktopA","mobileA",120000,90000)
 b:=newGateway("desktopB","mobileB",120000,90000)
 router:=accountRouter([]*gateway{a,b},false)
 id:="11111111-1111-1111-1111-111111111111"
 req(t,router,"POST","/desktop/poll","desktopA",`{"id":"`+id+`","project":"Private A","taskId":"task","chats":[{"id":"old","title":"Private chat"}]}`,200)
 w:=req(t,router,"GET","/projects","mobileB","",200)
 if strings.Contains(w.Body.String(),"Private"){t.Fatal("tenant data leaked")}
 w=req(t,router,"GET","/projects","mobileA","",200)
 if !strings.Contains(w.Body.String(),"Private chat"){t.Fatal("history missing")}
 req(t,router,"GET","/projects","desktopA","",404)
 req(t,router,"POST","/desktop/poll","mobileA",`{}`,404)
 req(t,router,"POST","/commands","mobileB",`{"id":"22222222-2222-2222-2222-222222222222","projectId":"`+id+`","taskId":"task","action":"inspect","targetTaskId":"old"}`,409)
}

func TestQuestionAnswerIsBoundToPendingInteraction(t *testing.T){
 g:=newGateway("desk","phone",120000,90000)
 id:="11111111-1111-1111-1111-111111111111"
 cid:="22222222-2222-2222-2222-222222222222"
 req(t,g.desktop(),"POST","/desktop/poll","desk",`{"id":"`+id+`","project":"Demo","taskId":"task","phase":"streaming","running":true}`,200)
 req(t,g.desktop(),"POST","/desktop/poll","desk",`{"id":"`+id+`","project":"Demo","taskId":"task","phase":"awaiting_followup","running":true,"pendingKind":"question","pendingTs":123}`,200)
 w:=req(t,g.mobile(),"GET","/projects","phone","",200)
 if strings.Contains(w.Body.String(),"completionId")||!strings.Contains(w.Body.String(),"Model is waiting"){t.Fatal(w.Body.String())}
 base:=`{"id":"`+cid+`","projectId":"`+id+`","taskId":"task","action":"answer","interactionKind":"question","prompt":"Option","interactionTs":`
 req(t,g.mobile(),"POST","/commands","phone",base+"122}",409)
 req(t,g.mobile(),"POST","/commands","phone",base+"123}",202)
}
