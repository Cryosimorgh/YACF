import { createHash, X509Certificate } from "node:crypto"
import { mkdir, readFile, writeFile, realpath } from "node:fs/promises"
import { homedir } from "node:os"
import path from "node:path"
import * as vscode from "vscode"

const dir=path.join(homedir(),".rimeforge","remote")
export function registerRemoteSetup():vscode.Disposable[]{
 return [
  vscode.commands.registerCommand("rimeforge.remote.connect",async()=>{
   try{
    const address=await vscode.window.showInputBox({title:"Relay IP or hostname",prompt:"IP or hostname:port. Default port 8789."})
    if(!address)return
    const url=new URL(address.includes("://")?address:"https://"+address)
    if(url.protocol!=="https:"||url.username||url.password||url.pathname!=="/"||url.search||url.hash)throw new Error("Invalid relay address")
    if(!url.port&&!/:443\/?$/.test(address))url.port="8789"
    const token=await vscode.window.showInputBox({title:"Account desktop token",password:true,ignoreFocusOut:true,validateInput:v=>/^[a-f0-9]{64}$/.test(v.trim())?undefined:"Enter the 64-character desktop token"})
    if(!token)return
    const fingerprint=await vscode.window.showInputBox({title:"Relay certificate SHA-256",ignoreFocusOut:true,validateInput:v=>/^[a-fA-F0-9]{64}$/.test(v.trim())?undefined:"Enter the relay fingerprint"})
    if(!fingerprint)return
    const files=await vscode.window.showOpenDialog({title:"Select relay public certificate (remote.crt)",canSelectMany:false,filters:{Certificate:["crt","pem","cer"]}})
    if(!files?.[0])return
    const certificate=await readFile(files[0].fsPath,"utf8")
    const actual=createHash("sha256").update(new X509Certificate(certificate).raw).digest("hex")
    if(actual!==fingerprint.trim().toLowerCase())throw new Error("Relay certificate fingerprint does not match")
    await mkdir(dir,{recursive:true})
    await writeFile(path.join(dir,"relay.json"),JSON.stringify({address:url.href,token:token.trim(),fingerprint:actual,certificate}),{mode:0o600})
    void vscode.window.showInformationMessage("RimeForge Remote relay configured for all local VS Code windows.")
   }catch(error){void vscode.window.showErrorMessage("RimeForge Remote: "+(error instanceof Error?error.message:"Configuration failed"))}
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
