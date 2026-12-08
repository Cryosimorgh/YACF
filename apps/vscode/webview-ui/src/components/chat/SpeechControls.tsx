import { useState } from "react"
import { PLATFORM_CONFIG, PlatformType } from "../../config/platform.config"

export function SpeechControls({text}:{text:string}) {
 const [enabled,setEnabled]=useState(()=>{try{return localStorage.getItem("rimeforge-tts")==="true"}catch{return false}})
 if(PLATFORM_CONFIG.type!==PlatformType.VSCODE)return null
 const send=(action:"speak"|"stop")=>PLATFORM_CONFIG.postMessage({type:"rimeforge_speech",rimeforge_speech:{action,...(action==="speak"?{text}:{})}})
 return <span className="inline-flex items-center gap-1 text-xs">
  <button type="button" className="text-description" title="Enable optional local text-to-speech" onClick={()=>{const next=!enabled;setEnabled(next);try{localStorage.setItem("rimeforge-tts",String(next))}catch{};if(!next)send("stop")}}>{enabled?"Voice on":"Voice off"}</button>
  {enabled&&<><button type="button" className="text-description" onClick={()=>send("speak")} title="Read response aloud">Listen</button><button type="button" className="text-description" onClick={()=>send("stop")} title="Stop speech">Stop</button></>}
 </span>
}
