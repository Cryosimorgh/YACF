package main

import (
 "encoding/json"
 "testing"
)

func TestOpenBotSnapshotIdentity(t *testing.T) {
 raw := []byte(`{"id":"11111111-1111-4111-8111-111111111111","kind":"openbot","parentProjectId":"22222222-2222-4222-8222-222222222222","project":"OpenBot","taskId":"33333333-3333-4333-8333-333333333333"}`)
 var s snapshot
 if err:=json.Unmarshal(raw,&s);err!=nil{t.Fatal(err)}
 if !validSnapshot(s){t.Fatal("valid assistant rejected")}
 encoded,err:=json.Marshal(project{snapshot:s})
 if err!=nil{t.Fatal(err)}
 var out map[string]any
 if err=json.Unmarshal(encoded,&out);err!=nil{t.Fatal(err)}
 if out["kind"]!="openbot"||out["parentProjectId"]!=s.ParentProjectID{t.Fatal("assistant identity lost")}
 s.ParentProjectID=""
 if validSnapshot(s){t.Fatal("unlinked assistant accepted")}
 s.Kind=""
 if !validSnapshot(s){t.Fatal("legacy AI snapshot rejected")}
}
