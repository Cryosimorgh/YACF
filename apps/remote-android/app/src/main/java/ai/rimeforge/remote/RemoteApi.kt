package ai.rimeforge.remote

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONObject
import org.json.JSONArray
import java.util.UUID
import java.net.URL
import java.security.KeyStore
import java.security.MessageDigest
import java.security.cert.X509Certificate
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.X509TrustManager

internal fun hex(bytes: ByteArray) = bytes.joinToString("") { "%02x".format(it.toInt() and 255) }
internal fun sha256(bytes: ByteArray) = hex(MessageDigest.getInstance("SHA-256").digest(bytes))
internal data class Pairing(val address: String, val fingerprint: String, val token: String)

// Accept an IP, hostname or host:port. TLS is an implementation detail, not
// a certificate or web-server configuration requirement for the user.
internal fun normalizeGatewayAddress(input: String): String {
    val raw = input.trim()
    require(raw.isNotEmpty()) { "Enter your workstation IP or hostname" }
    val hostPort = if (raw.startsWith("https://", ignoreCase = true)) raw.substring(8)
        else if (raw.startsWith("http://", ignoreCase = true)) raw.substring(7) else raw
    val authority = if (hostPort.count { it == ':' } > 1 && !hostPort.startsWith("[") && !hostPort.contains('/')) "[$hostPort]" else hostPort
    val u = URL("https://$authority")
    require(u.host.isNotBlank() && u.userInfo == null && u.query == null && u.ref == null &&
        (u.path.isEmpty() || u.path == "/") && (u.port == -1 || u.port in 1..65535)) {
        "Enter an IP or hostname, optionally followed by :port"
    }
    return URL("https", u.host, if (u.port == -1) { if(raw.startsWith("https://",ignoreCase=true)) 443 else 8789 } else u.port, "").toString()
}

// The PC packages endpoint, certificate pin and phone credential into one code.
// Existing persisted pairings continue to load without a migration.
internal fun parsePairingCode(input: String): Pairing {
    val parts=input.trim().split('|')
    require(parts.size==4 && parts[0]=="RF1") { "Copy the complete pairing code from your PC." }
    val fingerprint=parts[2].lowercase()
    val token=parts[3].lowercase()
    require(fingerprint.matches(Regex("[a-f0-9]{64}")) && token.matches(Regex("[a-f0-9]{64}"))) { "Invalid pairing code. Copy it again from your PC." }
    val address=normalizeGatewayAddress(parts[1])
    return Pairing(address,fingerprint,token)
}

internal object Settings {
    fun prefs(c: Context) = c.getSharedPreferences("remote", Context.MODE_PRIVATE)
    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val existing = store.getKey("remote-pairing", null) as? SecretKey
        if (existing != null) return existing
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder("remote-pairing", KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
        }.generateKey()
    }
    private const val registry="connection-registry-v1"
    const val maxConnections=16
    private fun encrypt(plain:String):String {
        val cipher=Cipher.getInstance("AES/GCM/NoPadding").apply{init(Cipher.ENCRYPT_MODE,key())}
        return Base64.encodeToString(cipher.iv+cipher.doFinal(plain.toByteArray(Charsets.UTF_8)),Base64.NO_WRAP)
    }
    private fun decrypt(value:String):String {
        val data=Base64.decode(value,Base64.NO_WRAP)
        require(data.size>=28){"Invalid encrypted connection data"}
        val cipher=Cipher.getInstance("AES/GCM/NoPadding").apply{init(Cipher.DECRYPT_MODE,key(),GCMParameterSpec(128,data.copyOfRange(0,12)))}
        return String(cipher.doFinal(data.copyOfRange(12,data.size)),Charsets.UTF_8)
    }
    private fun write(c:Context,items:List<ConnectionEntry>){
        val array=JSONArray()
        for(e in items)array.put(JSONObject().put("id",e.id).put("name",e.name).put("kind",e.kind)
            .put("enabled",e.enabled).put("address",e.pairing.address).put("fingerprint",e.pairing.fingerprint).put("token",e.pairing.token))
        check(prefs(c).edit().putString(registry,encrypt(array.toString())).remove("address").remove("fingerprint").remove("token").commit()){"Could not save connections"}
    }
    @Synchronized fun entries(c:Context):List<ConnectionEntry>{
        val prefs=prefs(c)
        val stored=prefs.getString(registry,null)
        if(stored!=null){
            val a=JSONArray(decrypt(stored))
            return (0 until a.length()).map{index->
                val o=a.getJSONObject(index)
                ConnectionEntry(o.getString("id"),o.getString("name"),o.getString("kind"),o.getBoolean("enabled"),
                    Pairing(o.getString("address"),o.getString("fingerprint"),o.getString("token")))
            }
        }
        val address=prefs.getString("address",null)?:return emptyList()
        val fp=prefs.getString("fingerprint",null)?:error("Missing old certificate pin")
        val token=decrypt(prefs.getString("token",null)?:error("Missing old pairing credential"))
        val old=ConnectionEntry(UUID.randomUUID().toString(),URL(address).authority,"Relay / direct",true,Pairing(address,fp,token))
        return listOf(old).also{write(c,it)}
    }
    @Synchronized fun add(c:Context,p:Pairing,name:String,kind:String):ConnectionEntry{
        val normalized=p.copy(address=normalizeGatewayAddress(p.address))
        require(normalized.fingerprint.matches(Regex("[a-f0-9]{64}"))&&normalized.token.matches(Regex("[a-f0-9]{64}"))){"Invalid pairing credential"}
        require(kind in listOf("Relay","Direct")){"Invalid connection type"}
        val all=entries(c)
        require(all.none{it.pairing==normalized}){"This connection is already saved"}
        require(all.size<maxConnections){"Maximum $maxConnections connections"}
        val entry=ConnectionEntry(UUID.randomUUID().toString(),name.trim().take(80).ifBlank{URL(normalized.address).authority},kind,true,normalized)
        write(c,all+entry)
        return entry
    }
    @Synchronized fun enable(c:Context,id:String,value:Boolean){
        val all=entries(c)
        require(all.any{it.id==id}){"Connection no longer exists"}
        write(c,all.map{if(it.id==id)it.copy(enabled=value)else it})
    }
    @Synchronized fun rename(c:Context,id:String,name:String){
        val all=entries(c)
        require(all.any{it.id==id}){"Connection no longer exists"}
        require(name.isNotBlank()){"Enter a connection name"}
        write(c,all.map{if(it.id==id)it.copy(name=name.trim().take(80))else it})
    }
    @Synchronized fun replace(c:Context,id:String,p:Pairing){
        val all=entries(c)
        require(all.any{it.id==id}){"Connection no longer exists"}
        require(all.none{it.id!=id&&it.pairing==p}){"This connection is already saved"}
        // A new pairing is a new routing identity. Never reuse old project or notification IDs.
        val replacement=all.map{if(it.id==id)it.copy(id=UUID.randomUUID().toString(),pairing=p)else it}
        write(c,replacement)
        prefs(c).edit().remove(Live.cacheKey(all.first{it.id==id}.pairing)).apply()
    }
    @Synchronized fun remove(c:Context,id:String){
        val all=entries(c)
        val target=all.firstOrNull{it.id==id}?:return
        write(c,all.filterNot{it.id==id})
        prefs(c).edit().remove(Live.cacheKey(target.pairing)).apply()
    }
}
internal data class ConnectionEntry(val id:String,val name:String,val kind:String,val enabled:Boolean,val pairing:Pairing)
internal class RemoteApi(private val p: Pairing) {
    private val tls = SSLContext.getInstance("TLS").apply {
        init(null, arrayOf<X509TrustManager>(object : X509TrustManager {
            override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
            override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String) { throw java.security.cert.CertificateException("Client trust unsupported") }
            override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String) {
                val leaf = chain.firstOrNull() ?: throw java.security.cert.CertificateException("Missing certificate")
                leaf.checkValidity()
                if (!MessageDigest.isEqual(sha256(leaf.encoded).toByteArray(), p.fingerprint.toByteArray()))
                    throw java.security.cert.CertificateException("Gateway certificate does not match pairing fingerprint")
            }
        }), null)
    }
    internal data class Reply(val body:String,val etag:String?,val unchanged:Boolean=false)
    fun call(path: String, body: JSONObject? = null): String = request(path,body).body
    fun projects(path:String,etag:String?):Reply = request(path,null,etag)
    private fun request(path:String,body:JSONObject?,etag:String?=null):Reply {
        val conn = URL(p.address + path).openConnection() as HttpsURLConnection
        conn.sslSocketFactory = tls.socketFactory
        // The user explicitly pins the exact certificate, rather than a DNS name.
        conn.hostnameVerifier = javax.net.ssl.HostnameVerifier { _, session ->
            runCatching { sha256((session.peerCertificates.first() as X509Certificate).encoded) == p.fingerprint }.getOrDefault(false)
        }
        conn.instanceFollowRedirects = false
        conn.connectTimeout = 5000
        conn.readTimeout = 8000
        conn.setRequestProperty("Authorization", "Bearer " + p.token)
        // Explicit negotiation prevents platform-dependent transparent decompression.
        conn.setRequestProperty("Accept-Encoding","gzip")
        if(etag!=null)conn.setRequestProperty("If-None-Match",etag)
        try {
            if (body != null) {
                conn.requestMethod = "POST"
                conn.doOutput = true
                conn.setRequestProperty("Content-Type", "application/json")
                conn.outputStream.use { it.write(body.toString().toByteArray()) }
            }
            val code = conn.responseCode
            if(code==304){
                require(etag!=null){"Unexpected unchanged relay response"}
                return Reply("",etag,true)
            }
            val result = (if (code in 200..299) conn.inputStream else conn.errorStream)?.use {
                readRemoteBody(it,conn.contentEncoding)
            } ?: ""
            if (code !in 200..299) throw IllegalStateException(runCatching { JSONObject(result).getString("error") }.getOrDefault("Gateway HTTP " + code))
            return Reply(result,conn.getHeaderField("ETag"))
        } finally { conn.disconnect() }
    }
}
