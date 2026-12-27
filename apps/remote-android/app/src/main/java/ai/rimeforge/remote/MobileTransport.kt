package ai.rimeforge.remote

import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.util.zip.GZIPInputStream

internal fun readRemoteBody(input:InputStream,encoding:String?,limit:Int=64*1024*1024):String {
    val decoded=when(encoding?.trim()?.lowercase()){
        null,"","identity"->input
        "gzip"->GZIPInputStream(input)
        else->error("Unsupported relay content encoding")
    }
    return decoded.use{source->
        val output=ByteArrayOutputStream()
        val buffer=ByteArray(8192)
        var size=0
        while(true){
            val count=source.read(buffer)
            if(count<0)break
            require(count<=limit-size){"Relay response exceeds size limit"}
            output.write(buffer,0,count)
            size+=count
        }
        output.toString(Charsets.UTF_8.name())
    }
}

// Scope validators to the exact requested project and reset on errors/reconnect.
internal class MobilePollCache {
    private var path=""
    private var etag:String?=null
    fun validator(nextPath:String):String?=if(path==nextPath)etag else null
    fun update(nextPath:String,nextTag:String?){path=nextPath;etag=nextTag}
    fun clear(){path="";etag=null}
}

internal fun mobileProjectsPath(connection:String,selected:String,visible:Boolean):String {
    val route=if(visible)runCatching{ConnectionRouting.parse(selected)}.getOrNull() else null
    val raw=route?.takeIf{it.first==connection}?.second
    val transcript=raw?.takeIf{it.matches(Regex("[a-fA-F0-9-]{36}"))} ?: "none"
    return "/projects?transcript="+transcript
}
