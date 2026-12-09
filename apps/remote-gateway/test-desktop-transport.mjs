// Run against the built Go relay. Deliberately disable patched HTTP request
// factories to simulate the VS Code proxy layer overriding custom agents.
import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { createHash, X509Certificate, randomBytes, randomUUID } from "node:crypto"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import http from "node:http"
import https from "node:https"
import tls from "node:tls"
import { stripTypeScriptTypes, syncBuiltinESMExports } from "node:module"
import { tmpdir } from "node:os"
import path from "node:path"
import { setTimeout as delay } from "node:timers/promises"

const home=await mkdtemp(path.join(tmpdir(),"rimeforge-relay-test-"))
const executable=path.resolve(process.argv[2]??"remote-dist/rimeforge-remote-gateway-linux-amd64")
const child=spawn(executable,["-listen","127.0.0.1:0","-discover-public-ip=false"],{env:{...process.env,HOME:home},stdio:["ignore","pipe","pipe"]})
let output=""
let exitError
child.on("error",error=>{exitError=error})
child.stdout.on("data",buf=>{output+=buf})
child.stderr.on("data",buf=>{output+=buf})
try{
 let endpoint
 for(let i=0;i<100;i++){
  if(exitError)throw exitError
  endpoint=output.match(/RimeForge Remote listening on (127\.0\.0\.1:\d+)/)?.[1]
  if(endpoint)break
  if(child.exitCode!==null)break
  await delay(50)
 }
 assert.ok(endpoint,"Relay failed to start: "+output)
 const cert=new X509Certificate(await readFile(path.join(home,".rimeforge","remote","remote.crt")))
 const pin=createHash("sha256").update(cert.raw).digest("hex")
 const originalTls=tls.connect
 tls.connect=(options,...rest)=>{assert.ok(Array.isArray(options.ca),"System CA loader would intercept TLS");return originalTls(options,...rest)}
 http.request=()=>{throw new Error("VS Code HTTP proxy wrapper invoked")}
 https.request=()=>{throw new Error("VS Code HTTPS proxy wrapper invoked")}
 syncBuiltinESMExports()
 const source=await readFile(new URL("../vscode/src/hosts/vscode/rimeforge-relay-tls.ts",import.meta.url),"utf8")
 const js=stripTypeScriptTypes(source,{mode:"strip"})
 const {pinnedRelayRequest:request}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"))
 const url=route=>new URL("https://"+endpoint+route)
 const secret=randomBytes(32).toString("hex")
 const token="rf1d_"+secret
 const mobile=createHash("sha256").update("rimeforge-mobile-v1:"+secret).digest("hex")
 const machine=randomUUID()
 const registration=JSON.stringify({workstationId:machine})
 assert.equal((await request(url("/health"),pin,"GET")).status,200)
 assert.equal((await request(url("/projects"),pin,"GET",undefined,mobile)).status,401)
 await assert.rejects(request(url("/desktop/register"),"0".repeat(64),"POST",registration,token),/fingerprint mismatch/)
 assert.equal((await request(url("/projects"),pin,"GET",undefined,mobile)).status,401,"Invalid pin leaked registration credentials")
 assert.equal((await request(url("/desktop/register"),pin,"POST",registration,token)).status,200)
 const snapshot={id:randomUUID(),workstationId:machine,project:"Proxy regression",taskId:"test",messages:[{kind:"text",text:"x".repeat(5000)}]}
 for(let i=0;i<3;i++)assert.equal((await request(url("/desktop/poll"),pin,"POST",JSON.stringify(snapshot),token)).status,200)
 const list=await request(url("/projects"),pin,"GET",undefined,mobile)
 assert.equal(list.status,200)
 assert.equal(JSON.parse(list.body)[0].project,"Proxy regression")
 assert.equal(JSON.parse(list.body)[0].messages[0].text.length,5000)
 console.log("PASS: certificate pin, proxy bypass, workstation registration, repeated heartbeat, mobile pairing, large response, wrong-pin credential isolation")
}finally{
 if(child.exitCode===null&&child.pid){child.kill();await new Promise(resolve=>child.once("close",resolve))}
 await rm(home,{recursive:true,force:true})
}
