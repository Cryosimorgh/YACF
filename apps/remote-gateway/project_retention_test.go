package main

import (
 "encoding/json"
 "fmt"
 "testing"
)

func TestProjectRegistrationRetention(t *testing.T) {
 old:=now;defer func(){now=old}()
 var clock int64=100000
 now=func()int64{return clock}
 g:=newGateway("desk","phone",120000,90000)
 a:="11111111-1111-1111-1111-111111111111"
 b:="22222222-2222-2222-2222-222222222222"
 poll:=func(id string){body,_:=json.Marshal(snapshot{ID:id,Project:"YACF",TaskID:"task",Ready:true});req(t,g.desktop(),"POST","/desktop/poll","desk",string(body),200)}
 list:=func()[]project{w:=req(t,g.mobile(),"GET","/projects","phone","",200);var rows []project;if err:=json.Unmarshal(w.Body.Bytes(),&rows);err!=nil{t.Fatal(err)};return rows}
 poll(a);poll(b)
 if len(list())!=2{t.Fatal("same-name live windows must remain independent")}
 clock+=projectOfflineAfter+1
 poll(b)
 rows:=list()
 if len(rows)!=2{t.Fatal("brief loss of heartbeat must retain both records")}
 for _,p:=range rows{if p.ID==a&&p.State!="disconnected"{t.Fatal("old window must be offline")}}
 clock+=projectRetention
 poll(b)
 rows=list()
 if len(rows)!=1||rows[0].ID!=b{t.Fatalf("expired window retained: %+v",rows)}
}

func TestProjectCapacityReclaimsOfflineButNotLive(t *testing.T) {
 old:=now;defer func(){now=old}()
 var clock int64=100000
 now=func()int64{return clock}
 g:=newGateway("desk","phone",120000,90000)
 poll:=func(i,status int){
  body,_:=json.Marshal(snapshot{ID:fmt.Sprintf("00000000-0000-0000-0000-%012d",i),Project:"Same name",Ready:true})
  req(t,g.desktop(),"POST","/desktop/poll","desk",string(body),status)
 }
 for i:=0;i<maxProjects;i++{poll(i,200)}
 poll(maxProjects,429)
 clock+=projectOfflineAfter+1
 for i:=1;i<maxProjects;i++{poll(i,200)}
 poll(maxProjects,200)
 if len(g.projects)!=maxProjects{t.Fatal("capacity changed")}
 if g.projects["00000000-0000-0000-0000-000000000000"]!=nil{t.Fatal("offline registration was not reclaimed")}
 poll(maxProjects+1,429)
}

func TestPruningKeepsCommandReceipt(t *testing.T) {
 old:=now;defer func(){now=old}()
 var clock int64=100000
 now=func()int64{return clock}
 g:=newGateway("desk","phone",120000,90000)
 id:="11111111-1111-1111-1111-111111111111"
 cmd:="22222222-2222-2222-2222-222222222222"
 s:=`{"id":"`+id+`","project":"YACF","taskId":"task","ready":true}`
 req(t,g.desktop(),"POST","/desktop/poll","desk",s,200)
 body:=`{"id":"`+cmd+`","projectId":"`+id+`","taskId":"task","action":"stop"}`
 req(t,g.mobile(),"POST","/commands","phone",body,202)
 req(t,g.desktop(),"POST","/desktop/poll","desk",s,200)
 clock+=projectRetention+1
 req(t,g.mobile(),"GET","/projects","phone","",200)
 if g.projects[id]!=nil||g.commands[cmd].Status!="unknown"{t.Fatal("stale project or outstanding command was not resolved")}
 req(t,g.desktop(),"POST","/desktop/poll","desk",s,200)
 req(t,g.mobile(),"POST","/commands","phone",body,200)
 if g.projects[id].Command!=nil{t.Fatal("old command replayed against restarted desktop")}
}
