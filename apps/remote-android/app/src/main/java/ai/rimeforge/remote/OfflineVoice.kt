package ai.rimeforge.remote

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import org.json.JSONObject
import org.vosk.Model
import org.vosk.Recognizer
import org.vosk.android.RecognitionListener
import org.vosk.android.SpeechService
import java.io.File
import java.net.URL
import java.util.Locale
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.zip.ZipInputStream
import javax.net.ssl.HttpsURLConnection

internal class OfflineVoice(private val context:Context) {
    data class SpeechModel(val id:String,val folder:String,val label:String)
    companion object {
        val models=listOf(
            SpeechModel("en","vosk-model-small-en-us-0.15","English · 40 MB"),
            SpeechModel("fa","vosk-model-small-fa-0.42","Persian · 53 MB")
        )
        private val downloads=Executors.newSingleThreadExecutor()
        private val downloading=AtomicBoolean(false)
    }
    private val worker=Executors.newSingleThreadExecutor()
    private val main=Handler(Looper.getMainLooper())
    private val root=File(context.filesDir,"speech-models").apply{mkdirs()}
    @Volatile var recording=false
        private set
    private var generation=0
    private var service:SpeechService?=null
    private var recognizer:Recognizer?=null
    private var model:Model?=null
    private fun location(id:String)=File(root,models.first{it.id==id}.folder)
    fun installed(id:String)=runCatching{File(location(id),".ready").isFile}.getOrDefault(false)
    fun download(id:String,report:(String)->Unit){
        val item=models.firstOrNull{it.id==id} ?: return report("Unknown model")
        if(installed(id))return report("Installed")
        if(!downloading.compareAndSet(false,true))return report("A model download is already running")
        downloads.execute{
            val staging=File(root,item.folder+".part")
            val zip=File(root,item.folder+".zip.part")
            try{
                staging.deleteRecursively();staging.mkdirs()
                val conn=URL("https://alphacephei.com/vosk/models/"+item.folder+".zip").openConnection() as HttpsURLConnection
                conn.instanceFollowRedirects=false;conn.connectTimeout=15000;conn.readTimeout=30000
                try{
                    require(conn.responseCode==200){"Model server HTTP "+conn.responseCode}
                    val expected=conn.contentLengthLong
                    var bytes=0L;var progress=-1
                    conn.inputStream.use{input->zip.outputStream().use{out->
                        val buf=ByteArray(65536)
                        while(true){
                            val n=input.read(buf);if(n<0)break;bytes+=n
                            require(bytes<=150_000_000){"Model download too large"}
                            out.write(buf,0,n)
                            val percent=if(expected>0)(bytes*100/expected).toInt() else (bytes/1_000_000).toInt()
                            if(percent!=progress){progress=percent;report(if(expected>0)"Downloading $percent%" else "Downloaded $percent MB")}
                        }
                    }}
                    require(expected<=0||bytes==expected){"Incomplete model download"}
                }finally{conn.disconnect()}
                report("Preparing offline model…")
                var total=0L;var entries=0
                ZipInputStream(zip.inputStream().buffered()).use{input->
                    while(true){
                        val entry=input.nextEntry ?: break
                        require(++entries<=5000){"Too many model files"}
                        val target=File(staging,entry.name).canonicalFile
                        require(target.path.startsWith(staging.canonicalPath+File.separator)){"Invalid archive path"}
                        if(entry.isDirectory)target.mkdirs() else{
                            target.parentFile?.mkdirs()
                            target.outputStream().use{out->
                                val buffer=ByteArray(65536)
                                while(true){val n=input.read(buffer);if(n<0)break;total+=n;require(total<=500_000_000){"Extracted model too large"};out.write(buffer,0,n)}
                            }
                        }
                        input.closeEntry()
                    }
                }
                val unpacked=File(staging,item.folder)
                require(File(unpacked,"am/final.mdl").isFile&&File(unpacked,"conf/model.conf").isFile){"Invalid model contents"}
                Model(unpacked.absolutePath).close()
                File(unpacked,".ready").writeText("verified model layout")
                val dest=location(id);dest.deleteRecursively()
                require(unpacked.renameTo(dest)){"Could not install model"}
                report("Installed "+item.label)
            }catch(e:Exception){report(e.message ?: "Model download failed")}
            finally{zip.delete();staging.deleteRecursively();downloading.set(false)}
        }
    }
    fun start(id:String,update:(String)->Unit,done:(String)->Unit){
        if(recording||!installed(id)){done("Offline model not ready");return}
        recording=true;val epoch=++generation
        worker.execute{
            var loaded:Model?=null;var rec:Recognizer?=null
            try{
                loaded=Model(location(id).absolutePath)
                rec=Recognizer(loaded,16000f)
                val readyModel=loaded;val readyRec=rec
                main.post{
                    if(epoch!=generation){readyRec.close();readyModel.close();return@post}
                    model=readyModel;recognizer=readyRec
                    val words=mutableListOf<String>()
                    fun value(s:String,k:String)=runCatching{JSONObject(s).optString(k)}.getOrDefault("")
                    fun append(s:String){if(s.isNotBlank())words.add(s)}
                    fun finish(msg:String){if(epoch!=generation)return;release();done(msg)}
                    try{
                        val svc=SpeechService(readyRec,16000f);service=svc
                        val started=svc.startListening(object:RecognitionListener{
                            override fun onPartialResult(hypothesis:String){if(epoch==generation)update((words+value(hypothesis,"partial")).filter{it.isNotBlank()}.joinToString(" "))}
                            override fun onResult(hypothesis:String){if(epoch==generation){append(value(hypothesis,"text"));update(words.joinToString(" "))}}
                            override fun onFinalResult(hypothesis:String){if(epoch==generation){append(value(hypothesis,"text"));update(words.joinToString(" "));finish("Dictation finished")}}
                            override fun onError(exception:Exception){finish(exception.message ?: "Recognition failed")}
                            override fun onTimeout(){finish("Dictation timed out")}
                        },120000)
                        if(!started)finish("Could not start microphone")
                    }catch(e:Exception){finish(e.message ?: "Microphone unavailable")}
                }
            }catch(e:Exception){
                rec?.close();loaded?.close()
                main.post{if(epoch==generation){recording=false;done(e.message ?: "Model load failed")}}
            }
        }
    }
    fun stop(){if(service!=null)service?.stop() else cancel()}
    fun cancel(){generation++;release()}
    private fun release(){
        recording=false
        service?.cancel();service?.shutdown();service=null
        recognizer?.close();recognizer=null
        model?.close();model=null
    }
    fun close(){cancel();worker.shutdown()}
}

internal class LocalSpeech(context:Context){
    private var ready=false
    private val engine=TextToSpeech(context){status->ready=status==TextToSpeech.SUCCESS}
    fun speak(text:String,error:(String)->Unit){
        if(!ready){error("Text-to-speech is not initialized");return}
        val voices=engine.voices.orEmpty().filter{!it.isNetworkConnectionRequired&&!it.features.orEmpty().contains("notInstalled")}
        val voice=voices.firstOrNull{it.locale.language==Locale.getDefault().language}
            ?: voices.firstOrNull{it.locale.language=="en"}
            ?: voices.firstOrNull()
        if(voice==null){error("Install an offline voice in Android settings");return}
        if(engine.setVoice(voice)!=TextToSpeech.SUCCESS){error("Offline voice unavailable");return}
        engine.stop()
        val plain=text.replace(Regex("```[\\s\\S]*?```")," code block ").replace(Regex("[#*`]"),"").trim()
        val limit=TextToSpeech.getMaxSpeechInputLength().coerceAtMost(3000)
        for((i,part) in plain.chunked(limit).withIndex()){
            if(engine.speak(part,if(i==0)TextToSpeech.QUEUE_FLUSH else TextToSpeech.QUEUE_ADD,null,"rimeforge-"+i)==TextToSpeech.ERROR){error("Speech playback failed");break}
        }
    }
    fun stop(){engine.stop()}
    fun close(){engine.stop();engine.shutdown()}
}
