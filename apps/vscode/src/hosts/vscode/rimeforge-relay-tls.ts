import { createHash, X509Certificate } from "node:crypto"
import { Agent, request as httpsRequest } from "node:https"
import { isIP } from "node:net"
import { connect as tlsConnect } from "node:tls"

// A self-signed relay leaf is trusted by its exact out-of-band SHA-256 pin,
// not by a system CA. Never attach an HTTP request until the pin is verified.
export function pinnedRelayRequest(url: URL, fingerprint: string, method: "GET" | "POST", payload?: string, credential?: string): Promise<{ status: number; body: string; certificate: string }> {
 if(url.protocol!=="https:"||url.username||url.password||!/^[a-f0-9]{64}$/.test(fingerprint))throw new Error("Invalid pinned relay endpoint")
 return new Promise((resolve,reject)=>{
  const host=url.hostname.replace(/^\[|\]$/g,"")
  const agent=new Agent({keepAlive:false,maxCachedSessions:0})
  const socket=tlsConnect({host,port:Number(url.port||443),servername:isIP(host)?undefined:host,rejectUnauthorized:false,minVersion:"TLSv1.2"})
  const timeout=setTimeout(()=>finish(new Error("Relay request timed out")),6000)
  let settled=false
  function finish(error?:unknown,result?:{status:number;body:string;certificate:string}){
   if(settled)return
   settled=true;clearTimeout(timeout)
   agent.destroy();socket.destroy()
   if(error!==undefined)reject(error);else if(result)resolve(result);else reject(new Error("Relay connection closed"))
  }
  socket.on("error",finish)
  socket.once("close",()=>finish(new Error("Relay connection closed before response")))
  socket.once("secureConnect",()=>{
   try{
    const peer=socket.getPeerCertificate()
    if(!peer.raw)throw new Error("Relay did not present a certificate")
    const cert=new X509Certificate(peer.raw)
    if(createHash("sha256").update(cert.raw).digest("hex")!==fingerprint)throw new Error("Relay certificate fingerprint mismatch")
    if(!(Date.now()>=Date.parse(cert.validFrom)&&Date.now()<=Date.parse(cert.validTo)))throw new Error("Relay certificate expired or not yet valid")
    // Only this already authenticated TLS socket can carry the HTTP request.
    agent.createConnection=()=>socket
    const req=httpsRequest(url,{method,agent,headers:{...(credential?{Authorization:"Bearer "+credential}:{}),...(payload===undefined?{}:{"Content-Type":"application/json","Content-Length":Buffer.byteLength(payload)})}},res=>{
     let body=""
     res.setEncoding("utf8")
     res.on("data",chunk=>{body+=chunk;if(body.length>2_000_000)finish(new Error("Relay response too large"))})
     res.on("error",finish)
     res.on("end",()=>finish(undefined,{status:res.statusCode??0,body,certificate:cert.toString()}))
    })
    req.on("error",finish);req.end(payload)
   }catch(error){finish(error)}
  })
 })
}
