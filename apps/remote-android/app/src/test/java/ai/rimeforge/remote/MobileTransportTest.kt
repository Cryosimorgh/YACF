package ai.rimeforge.remote

import org.junit.Assert.*
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.util.zip.GZIPOutputStream

class MobileTransportTest {
    @Test fun gzipAndIdentityPreserveChatExactly(){
        val text="Reasoning: سلام — tool call\n".repeat(5000)
        val raw=text.toByteArray(Charsets.UTF_8)
        val compressed=ByteArrayOutputStream().also{out->GZIPOutputStream(out).use{it.write(raw)}}.toByteArray()
        assertEquals(text,readRemoteBody(ByteArrayInputStream(raw),null))
        assertEquals(text,readRemoteBody(ByteArrayInputStream(compressed),"gzip"))
        assertTrue(compressed.size<raw.size/5)
        try{readRemoteBody(ByteArrayInputStream(compressed),"gzip",100);fail("Decoded body limit not enforced")}
        catch(_:IllegalArgumentException){}
    }
    @Test fun onlyVisibleSelectedConnectionGetsTranscript(){
        val id="11111111-1111-1111-1111-111111111111"
        assertEquals("/projects?transcript="+id,mobileProjectsPath("a","a/"+id,true))
        assertEquals("/projects?transcript=none",mobileProjectsPath("a","a/"+id,false))
        assertEquals("/projects?transcript=none",mobileProjectsPath("b","a/"+id,true))
    }
    @Test fun cacheDoesNotReuseValidatorsAcrossSelectionsOrErrors(){
        val cache=MobilePollCache()
        cache.update("a","tag")
        assertEquals("tag",cache.validator("a"))
        assertNull(cache.validator("b"))
        cache.clear()
        assertNull(cache.validator("a"))
    }
}
