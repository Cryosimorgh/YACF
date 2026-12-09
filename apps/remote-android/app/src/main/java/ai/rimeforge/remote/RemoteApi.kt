package ai.rimeforge.remote

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONObject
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
    return URL("https", u.host, if (u.port == -1) 8789 else u.port, "").toString()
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
    fun save(c: Context, p: Pairing) {
        val address = normalizeGatewayAddress(p.address)
        require(p.fingerprint.matches(Regex("[a-f0-9]{64}")) && p.token.matches(Regex("[a-f0-9]{64}"))) { "Token and certificate fingerprint must be 64 hex characters" }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, key()) }
        val encrypted = cipher.doFinal(p.token.toByteArray(Charsets.UTF_8))
        prefs(c).edit().putString("address", address).putString("fingerprint", p.fingerprint)
            .putString("token", Base64.encodeToString(cipher.iv + encrypted, Base64.NO_WRAP)).apply()
    }
    fun load(c: Context): Pairing? = runCatching {
        val p = prefs(c)
        val address = p.getString("address", null) ?: return null
        val fp = p.getString("fingerprint", null) ?: return null
        val data = Base64.decode(p.getString("token", null) ?: return null, Base64.NO_WRAP)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, data.copyOfRange(0, 12))) }
        Pairing(address, fp, String(cipher.doFinal(data.copyOfRange(12, data.size)), Charsets.UTF_8))
    }.getOrNull()
}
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
    fun call(path: String, body: JSONObject? = null): String {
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
        try {
            if (body != null) {
                conn.requestMethod = "POST"
                conn.doOutput = true
                conn.setRequestProperty("Content-Type", "application/json")
                conn.outputStream.use { it.write(body.toString().toByteArray()) }
            }
            val code = conn.responseCode
            val result = (if (code in 200..299) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
            if (code !in 200..299) throw IllegalStateException(runCatching { JSONObject(result).getString("error") }.getOrDefault("Gateway HTTP " + code))
            return result
        } finally { conn.disconnect() }
    }
}
