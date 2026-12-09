import { createHash, randomBytes, X509Certificate } from "node:crypto"
import { connect as tlsConnect } from "node:tls"
import { isIP } from "node:net"
import { mkdir, readFile, writeFile, realpath } from "node:fs/promises"
import { homedir } from "node:os"
import path from "node:path"
import * as vscode from "vscode"

const dir=path.join(homedir(),".rimeforge","remote")
type RelayConfig={address:string;token:string;fingerprint:string;certificate:string;pairingVersion:number}
const configPath=path.join(dir,"relay.json")

async function localSecret(fingerprint:string){
 await mkdir(dir,{recursive:true})
 const file=path.join(dir,"relay-secret-"+fingerprint)
 try{await writeFile(file,randomBytes(32).toString("hex"),{flag:"wx",mode:0o600})}
 catch(e){if((e as NodeJS.ErrnoException).code!=="EEXIST")throw e}
 const value=(await readFile(file,"utf8")).trim()
 if(!/^[a-f0-9]{64}$/.test(value))throw new Error("Invalid local pairing secret")
 return value
}
async function relayCertificate(url:URL,expected:string):Promise<string>{
 // Probe only the public certificate. No auth headers or secrets are sent.
 // The operator's known fingerprint is checked before saving or connecting.
 return new Promise((resolve,reject)=>{
  const host=url.hostname.replace(/^\[|\]$/g,"")
  const socket=tlsConnect({host,port:Number(url.port||443),servername:isIP(host)?undefined:host,rejectUnauthorized:false})
  socket.setTimeout(5000,()=>socket.destroy(new Error("Relay certificate lookup timed out")))
  socket.once("error",reject)
  socket.once("close",()=>reject(new Error("Relay closed before certificate verification")))
  socket.once("secureConnect",()=>{
   try{
    const raw=socket.getPeerCertificate().raw
    if(!raw)throw new Error("Relay did not present a certificate")
    const cert=new X509Certificate(raw)
    const actual=createHash("sha256").update(cert.raw).digest("hex")
    if(actual!==expected)throw new Error("Relay certificate fingerprint mismatch. Check the server's fingerprint.")
    if(Date.now()<Date.parse(cert.validFrom)||Date.now()>Date.parse(cert.validTo))throw new Error("Relay certificate expired or not yet valid")
    resolve(cert.toString())
   }catch(error){reject(error)}
   finally{socket.destroy()}
  })
 })
}
async function copyPairing(){
 const config=JSON.parse(await readFile(configPath,"utf8")) as RelayConfig
 if(config.pairingVersion!==1||!/^[a-f0-9]{64}$/.test(config.token)||!/^[a-f0-9]{64}$/.test(config.fingerprint))throw new Error("Connect to the relay first to generate a PC-owned pairing code")
 const mobile=createHash("sha256").update("rimeforge-mobile-v1:"+config.token).digest("hex")
 await vscode.env.clipboard.writeText(["RF1",config.address,config.fingerprint,mobile].join("|"))
 void vscode.window.showInformationMessage("This PC's pairing code copied. Paste it into RimeForge Remote on your phone. Keep it private.")
}
export function registerRemoteSetup():vscode.Disposable[]{
 return [
  vscode.commands.registerCommand("rimeforge.remote.connect",async()=>{
   try{
    const address=await vscode.window.showInputBox({title:"Relay IP or hostname",prompt:"IP or hostname:port. Default port 8789."})
    if(!address)return
    const url=new URL(address.includes("://")?address:"https://"+address)
    if(url.protocol!=="https:"||url.username||url.password||url.pathname!=="/"||url.search||url.hash)throw new Error("Invalid relay address")
    if(!url.port&&!/:443\/?$/.test(address))url.port="8789"
    const fingerprint=await vscode.window.showInputBox({title:"Relay certificate SHA-256",prompt:"The one common fingerprint printed by the relay server.",ignoreFocusOut:true,validateInput:v=>/^[a-fA-F0-9]{64}$/.test(v.trim())?undefined:"Enter the relay fingerprint"})
    if(!fingerprint)return
    const actual=fingerprint.trim().toLowerCase()
    const certificate=await relayCertificate(url,actual)
    const token=await localSecret(actual)
    await writeFile(configPath,JSON.stringify({address:url.href,token,fingerprint:actual,certificate,pairingVersion:1}),{mode:0o600})
    if(await vscode.window.showInformationMessage("This PC is configured. All local VS Code windows will register automatically.","Copy pairing code")==="Copy pairing code")await copyPairing()
   }catch(error){void vscode.window.showErrorMessage("RimeForge Remote: "+(error instanceof Error?error.message:"Configuration failed"))}
  }),
  vscode.commands.registerCommand("rimeforge.remote.copyPairingCode",async()=>{
   try{await copyPairing()}catch(error){void vscode.window.showErrorMessage("RimeForge Remote: "+(error instanceof Error?error.message:"Pairing failed"))}
  }),
  vscode.commands.registerCommand("rimeforge.remote.approveProjectRoot",async()=>{
   try{
    const files=await vscode.window.showOpenDialog({title:"Choose a parent folder for remote project creation",canSelectFiles:false,canSelectFolders:true,canSelectMany:false})
    if(!files?.[0])return
    const root=await realpath(files[0].fsPath)
    if(await vscode.window.showWarningMessage("Allow this remote account to open and create projects under "+root+"?",{modal:true},"Allow")!=="Allow")return
    await mkdir(dir,{recursive:true})
    const file=path.join(dir,"project-roots.json")
    let roots:string[]=[]
    try{const value:unknown=JSON.parse(await readFile(file,"utf8"));if(!Array.isArray(value)||!value.every(v=>typeof v==="string"))throw new Error("Invalid project root configuration");roots=value}catch(e){if((e as NodeJS.ErrnoException).code!=="ENOENT")throw e}
    await writeFile(file,JSON.stringify([...new Set([...roots,root])]),{mode:0o600})
    void vscode.window.showInformationMessage("Remote project root approved.")
   }catch(error){void vscode.window.showErrorMessage("RimeForge Remote: "+(error instanceof Error?error.message:"Configuration failed"))}
  }),
 ]
}
