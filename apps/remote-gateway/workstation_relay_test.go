package main

import("encoding/json";"strings";"testing")

func TestWorkstationOwnedPairing(t *testing.T){
 relay:=newWorkstationRelay(4,120000,90000)
 a,b:=strings.Repeat("a",64),strings.Repeat("b",64)
 phoneA,phoneB:=workstationMobileToken(a),workstationMobileToken(b)
 machineA:="11111111-1111-1111-1111-111111111111"
 machineB:="22222222-2222-2222-2222-222222222222"
 first:="33333333-3333-3333-3333-333333333333"
 second:="44444444-4444-4444-4444-444444444444"
 other:="55555555-5555-5555-5555-555555555555"
 poll:=func(token,machine,id,title string,status int){
  s:=snapshot{ID:id,WorkstationID:machine,Project:title,TaskID:"task",Ready:true}
  raw,_:=json.Marshal(s)
  req(t,relay,"POST","/desktop/poll",desktopPrefix+token,string(raw),status)
 }
 req(t,relay,"GET","/projects",phoneA,"",401)
 poll(a,machineA,first,"A project",200)
 poll(a,machineA,second,"A second window",200)
 poll(b,machineB,other,"B private project",200)
 // Same relay, same network, separate PC-generated credentials.
 w:=req(t,relay,"GET","/projects",phoneA,"",200)
 if !strings.Contains(w.Body.String(),"A project")||!strings.Contains(w.Body.String(),"A second window")||strings.Contains(w.Body.String(),"B private project"){t.Fatal(w.Body.String())}
 w=req(t,relay,"GET","/projects",phoneB,"",200)
 if !strings.Contains(w.Body.String(),"B private project")||strings.Contains(w.Body.String(),"A project"){t.Fatal(w.Body.String())}
 req(t,relay,"GET","/projects",desktopPrefix+a,"",403)
 req(t,relay,"POST","/desktop/poll",phoneA,"{}",403)
 poll(a,machineB,other,"Impersonation",409)
 cmd:=`{"id":"66666666-6666-6666-6666-666666666666","projectId":"`+other+`","taskId":"task","action":"stop"}`
 req(t,relay,"POST","/commands",phoneA,cmd,409)
 req(t,relay,"POST","/commands",phoneB,cmd,202)
 req(t,relay,"GET","/command?id=66666666-6666-6666-6666-666666666666",phoneA,"",404)
 // Registration is automatic again after relay restart, with unchanged phone code.
 relay=newWorkstationRelay(4,120000,90000)
 poll(a,machineA,first,"A project",200)
 req(t,relay,"GET","/projects",phoneA,"",200)
}
func TestWorkstationRegistrationLimit(t *testing.T){
 relay:=newWorkstationRelay(1,120000,90000)
 a,b:=strings.Repeat("a",64),strings.Repeat("b",64)
 req(t,relay,"POST","/desktop/poll",desktopPrefix+a,"{}",400)
 if len(relay.desktop)!=0{t.Fatal("invalid registration allocated a tenant")}
 raw:=`{"id":"11111111-1111-1111-1111-111111111111","workstationId":"22222222-2222-2222-2222-222222222222","project":"A"}`
 req(t,relay,"POST","/desktop/poll",desktopPrefix+a,raw,200)
 req(t,relay,"POST","/desktop/poll",desktopPrefix+b,raw,429)
}

func TestPairingBeforeFirstSnapshot(t *testing.T){
 relay:=newWorkstationRelay(4,120000,90000)
 a:=strings.Repeat("a",64)
 phone:=workstationMobileToken(a)
 machine:="11111111-1111-1111-1111-111111111111"
 register:=`{"workstationId":"`+machine+`"}`
 req(t,relay,"GET","/health","","",200)
 req(t,relay,"GET","/projects",phone,"",401)
 req(t,relay,"POST","/desktop/register",phone,register,403)
 req(t,relay,"POST","/desktop/register",desktopPrefix+a,`{"workstationId":"bad"}`,400)
 req(t,relay,"POST","/desktop/register",desktopPrefix+a,register,200)
 req(t,relay,"POST","/desktop/register",desktopPrefix+a,register,200)
 w:=req(t,relay,"GET","/projects",phone,"",200)
 var list []project
 if err:=json.Unmarshal(w.Body.Bytes(),&list);err!=nil||len(list)!=0{t.Fatal("Registration must not invent projects: "+w.Body.String())}
 req(t,relay,"POST","/desktop/register",desktopPrefix+a,`{"workstationId":"22222222-2222-2222-2222-222222222222"}`,409)
 s:=snapshot{ID:"33333333-3333-3333-3333-333333333333",WorkstationID:machine,Project:"A"}
 raw,_:=json.Marshal(s)
 req(t,relay,"POST","/desktop/poll",desktopPrefix+a,string(raw),200)
 w=req(t,relay,"GET","/projects",phone,"",200)
 if !strings.Contains(w.Body.String(),"\"project\":\"A\""){t.Fatal(w.Body.String())}
}
