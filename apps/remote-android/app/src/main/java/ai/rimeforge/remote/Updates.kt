package ai.rimeforge.remote

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Settings as AndroidSettings
import androidx.core.content.FileProvider
import org.json.JSONArray
import java.io.File
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import javax.net.ssl.HttpsURLConnection

internal object Updates {
    private val executor = Executors.newSingleThreadExecutor()
    private val checking = AtomicBoolean(false)
    @Volatile var status = "Automatic update checks enabled"
    private val tag = Regex("remote-v(\\d+)\\.(\\d+)\\.(\\d+)")
    // Legacy 1.0 tags used versionCode directly. Modern tags encode major/minor/patch.
    internal fun releaseCode(name: String): Long? {
        val parts=tag.matchEntire(name)?.groupValues ?: return null
        val major=parts[1].toLongOrNull() ?: return null
        val minor=parts[2].toLongOrNull() ?: return null
        val patch=parts[3].toLongOrNull() ?: return null
        if(major==1L && minor==0L) return patch.takeIf{it in 1L..2_100_000_000L}
        if(major !in 2L..2100L || minor !in 0L..999L || patch !in 0L..999L) return null
        return (major*1_000_000+minor*1000+patch).takeIf{it<=2_100_000_000}
    }
    private const val repo = "Cryosimorgh/YACF"
    private fun dir(c: Context) = File(c.filesDir,"updates").apply { mkdirs() }
    private fun apk(c: Context) = File(dir(c),"remote.apk")
    private fun installed(c: Context) = c.packageManager.getPackageInfo(c.packageName,PackageManager.GET_SIGNING_CERTIFICATES)
    private fun version(info: android.content.pm.PackageInfo): Long = info.longVersionCode
    private fun verified(c: Context,file: File): Boolean {
        if (!file.isFile || android.os.Build.VERSION.SDK_INT < 28) return false
        val pm = c.packageManager
        val current = installed(c)
        val candidate = pm.getPackageArchiveInfo(file.absolutePath,PackageManager.GET_SIGNING_CERTIFICATES) ?: return false
        val a = current.signingInfo?.apkContentsSigners?.map { sha256(it.toByteArray()) }?.toSet() ?: return false
        val b = candidate.signingInfo?.apkContentsSigners?.map { sha256(it.toByteArray()) }?.toSet() ?: return false
        return candidate.packageName == c.packageName && version(candidate)>version(current) && a.isNotEmpty() && a==b
    }
    fun schedule(c: Context,manual: Boolean = false) {
        val app=c.applicationContext
        if (!manual && !Settings.prefs(app).getBoolean("auto-update",true)) return
        if (!checking.compareAndSet(false,true)) return
        executor.execute {
            try { check(app) } catch(e: Exception) { status="Update check: "+(e.message ?: "failed") } finally { checking.set(false) }
        }
    }
    private fun open(url: String): HttpsURLConnection = (URL(url).openConnection() as HttpsURLConnection).apply {
        connectTimeout=10000;readTimeout=20000
        setRequestProperty("User-Agent","RimeForge-Remote-Updater")
    }
    private fun check(c: Context) {
        status="Checking GitHub releases…"
        val current=version(installed(c))
        // Do not use /latest: desktop VSIX and Android releases share this repository.
        val conn=open("https://api.github.com/repos/"+repo+"/releases?per_page=100")
        val releases=try { JSONArray(conn.inputStream.bufferedReader().use{it.readText()}) } finally {conn.disconnect()}
        var newest=0L; var asset: org.json.JSONObject?=null; var selectedTag=""
        var latestPreview=0L; var latestSigned=0L
        for(i in 0 until releases.length()){
            val r=releases.getJSONObject(i)
            if(r.optBoolean("draft")) continue
            val name=r.optString("tag_name")
            if(name.startsWith("remote-dev-v")){
                val preview=releaseCode(name.replace("remote-dev-v","remote-v"))
                if(preview!=null && (r.optJSONArray("assets")?.let { a -> (0 until a.length()).any { a.getJSONObject(it).optString("name")=="rimeforge-remote-dev-"+name.removePrefix("remote-dev-v")+".apk" } } == true)) latestPreview=maxOf(latestPreview,preview)
            }
            val n=releaseCode(name) ?: continue
            latestSigned=maxOf(latestSigned,n)
            if(n<=newest || n<=current) continue
            val assets=r.optJSONArray("assets") ?: continue
            for(j in 0 until assets.length()){
                val a=assets.getJSONObject(j)
                if(a.optString("name")=="rimeforge-remote-"+name.removePrefix("remote-v")+".apk" && a.optString("digest").matches(Regex("sha256:[a-f0-9]{64}"))){
                    newest=n;asset=a;selectedTag=name;break
                }
            }
        }
        val selected=asset ?: run {
            status=when {
                latestSigned==0L && latestPreview>current -> "New preview available. Permanent signing required for in-place updates."
                latestSigned==0L -> "Development preview · no signed update channel configured"
                latestSigned>current -> "New signed release exists, but its verified APK is unavailable"
                latestPreview>current -> "Newer development preview available; signed channel unchanged"
                else -> "Up to date on signed channel (${installed(c).versionName})"
            }
            return
        }
        val file=apk(c)
        if(verified(c,file)) {
            val cached=c.packageManager.getPackageArchiveInfo(file.absolutePath,0)
            if(cached!=null && version(cached)==newest){announce(c,cached.versionName ?: selectedTag.removePrefix("remote-v"));return}
        }
        val url=selected.getString("browser_download_url")
        require(url=="https://github.com/"+repo+"/releases/download/"+selectedTag+"/rimeforge-remote-"+selectedTag.removePrefix("remote-v")+".apk") { "Unexpected release URL" }
        val size=selected.getLong("size")
        require(size in 1..150_000_000) { "Invalid APK size" }
        val expected=selected.getString("digest").removePrefix("sha256:")
        val temp=File(dir(c),"remote-download.apk")
        status="Downloading signed update…"
        val download=open(url); val digest=MessageDigest.getInstance("SHA-256")
        try {
            download.inputStream.use { input -> temp.outputStream().use { out ->
                val buf=ByteArray(65536);var count=0L
                while(true){ val n=input.read(buf);if(n<0)break;count+=n;require(count<=size){"APK exceeds expected size"};digest.update(buf,0,n);out.write(buf,0,n) }
                require(count==size && hex(digest.digest())==expected){"APK integrity check failed"}
            }}
            require(verified(c,temp)){"New signed APK cannot replace this installation. Install the first production APK once (uninstall debug preview if required)."}
            val candidate=c.packageManager.getPackageArchiveInfo(temp.absolutePath,0) ?: error("Invalid APK")
            require(version(candidate)==newest){"APK version mismatch"}
            if(file.exists())file.delete()
            require(temp.renameTo(file)){"Could not save update"}
            announce(c,candidate.versionName ?: selectedTag.removePrefix("remote-v"))
        }finally{ download.disconnect();temp.delete() }
    }
    private fun announce(c: Context,v: String){
        status="Version "+v+" downloaded. Install update."
        val nm=c.getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel("updates","Application updates",NotificationManager.IMPORTANCE_DEFAULT))
        if(nm.areNotificationsEnabled())nm.notify(2,Notification.Builder(c,"updates").setSmallIcon(R.drawable.ic_remote)
            .setContentTitle("RimeForge Remote update ready").setContentText("Tap to install version "+v)
            .setContentIntent(MonitorService.openApp(c,"",2)).setAutoCancel(true).build())
    }
    fun install(c: Context){
        val file=apk(c)
        require(verified(c,file)){"No verified newer update downloaded"}
        if(!c.packageManager.canRequestPackageInstalls()){
            c.startActivity(Intent(AndroidSettings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+c.packageName)))
            return
        }
        val uri=FileProvider.getUriForFile(c,c.packageName+".updates",file)
        c.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri,"application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
    }
}
