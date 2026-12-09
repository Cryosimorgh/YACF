import { createHash, randomBytes, X509Certificate } from "node:crypto"
import { connect as tlsConnect } from "node:tls"
import { isIP } from "node:net"
import { mkdir, readFile, writeFile, realpath, rename, rm } from "node:fs/promises"
import { homedir } from "node:os"
import path from "node:path"
import * as vscode from "vscode"

const dir=path.join(homedir(),".rimeforge","remote")
type RelayConfig={address:string;token:string;fingerprint:string;certificate:string;pairingVersion:number; paused?:boolean}
const configPath=path.join(dir,"relay.json")
let heartbeat: { address: string; fingerprint: string; at: number } | undefined

export function recordRemoteHeartbeat(address:string,fingerprint:string){
 heartbeat={address,fingerprint,at:Date.now()}
}

async function readConfig():Promise<RelayConfig|undefined>{
 try{return JSON.parse(await readFile(configPath,"utf8")) as RelayConfig}
 catch(e){if((e as NodeJS.ErrnoException).code==="ENOENT")return undefined;throw e}
}

async function saveConfig(config:RelayConfig){
 await mkdir(dir,{recursive:true})
 const temporary=configPath+"."+randomBytes(8).toString("hex")+".tmp"
 try{
  await writeFile(temporary,JSON.stringify(config),{flag:"wx",mode:0o600})
  await rename(temporary,configPath)
 }finally{await rm(temporary,{force:true}).catch(()=>{})}
}

async function configureRelay(address:string,fingerprint:string){
 address=address.trim()
 const url=new URL(address.includes("://")?address:"https://"+address)
 if(url.protocol!=="https:"||url.username||url.password||url.pathname!=="/"||url.search||url.hash||!url.hostname)throw new Error("Invalid relay address")
 if(!url.port&&!/:443\/?$/.test(address))url.port="8789"
 const actual=fingerprint.trim().toLowerCase()
 if(!/^[a-f0-9]{64}$/.test(actual))throw new Error("Enter the relay's 64-character certificate fingerprint")
 const certificate=await relayCertificate(url,actual)
 const token=await localSecret(actual)
 heartbeat=undefined
 await saveConfig({address:url.href,token,fingerprint:actual,certificate,pairingVersion:1,paused:false})
}

async function remoteStatus(){
 const config=await readConfig()
 const configured=config?.pairingVersion===1
 const lastSeen=configured&&heartbeat&&heartbeat.address===config?.address&&heartbeat.fingerprint===config?.fingerprint?heartbeat.at:0
 return {
  configured,
  address:config?.address??"",
  fingerprint:config?.fingerprint??"",
  paused:!!config?.paused,
  connected:!!configured&&!config?.paused&&lastSeen>0&&Date.now()-lastSeen<15000,
  lastSeen,
 }
}

// Local settings only: never return the desktop secret or phone bearer token
// through the webview RPC. Copying a pairing code uses the desktop clipboard.
export async function manageRemoteSettings(action:string){
 if(action==="get")return remoteStatus()
 if(action==="copy"){await copyPairing()}
 else if(action==="root"){await vscode.commands.executeCommand("rimeforge.remote.approveProjectRoot")}
 else if(action==="pause"||action==="resume"){
  const config=await readConfig()
  if(config?.pairingVersion!==1)throw new Error("Configure the relay first")
  heartbeat=undefined
  await saveConfig({...config,paused:action==="pause"})
 }else if(action.startsWith("configure:")){
  const request:unknown=JSON.parse(action.slice("configure:".length))
  if(!request||typeof request!=="object"||!("address" in request)||!("fingerprint" in request)||typeof request.address!=="string"||typeof request.fingerprint!=="string")throw new Error("Invalid relay settings")
  await configureRelay(request.address,request.fingerprint)
 }else throw new Error("Unknown remote settings action")
 return remoteStatus()
}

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
    const fingerprint=await vscode.window.showInputBox({title:"Relay certificate SHA-256",prompt:"The one common fingerprint printed by the relay server.",ignoreFocusOut:true,validateInput:v=>/^[a-fA-F0-9]{64}$/.test(v.trim())?undefined:"Enter the relay fingerprint"})
    if(!fingerprint)return
    await configureRelay(address,fingerprint)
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
