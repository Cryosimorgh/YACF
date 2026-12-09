package ai.rimeforge.remote

import android.app.*
import android.content.Context
import android.content.Intent
import android.os.IBinder
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

internal object Live {
    @Volatile var projects = JSONArray()
    fun cacheKey(p: Pairing)= "project-cache-"+sha256((p.address+":"+p.fingerprint+":"+p.token).toByteArray())
    fun restore(c: Context){
        val p=Settings.load(c) ?: return
        projects=runCatching{JSONArray(Settings.prefs(c).getString(cacheKey(p),"[]"))}.getOrDefault(JSONArray())
    }
    @Volatile var error = "Not connected"
    @Volatile var selected = ""
    @Volatile var selectedChat = ""
    @Volatile var visible = false
    @Volatile var changed = 0L
    val requests = Executors.newSingleThreadExecutor()
    fun command(c: Context, body: JSONObject, done: (String) -> Unit) {
        requests.execute {
            val result = runCatching { RemoteApi(Settings.load(c) ?: kotlin.error("Pair gateway first")).call("/commands", body); "Command submitted" }
            done(result.getOrElse { it.message ?: "Command outcome unknown; refresh before retrying" })
        }
    }
    private val historyRequests = Executors.newSingleThreadExecutor()
    fun readChat(c: Context, project: String, active: String, chat: String, offset: Int, done: (Result<JSONObject>) -> Unit) {
        historyRequests.execute {
            val result = runCatching {
                val api=RemoteApi(Settings.load(c) ?: kotlin.error("Pair relay first"))
                val id=java.util.UUID.randomUUID().toString()
                api.call("/commands",JSONObject().put("id",id).put("projectId",project).put("taskId",active)
                    .put("targetTaskId",chat).put("action","inspect").put("offset",offset))
                val until=android.os.SystemClock.elapsedRealtime()+40_000
                while(android.os.SystemClock.elapsedRealtime()<until){
                    val response=JSONObject(api.call("/command?id="+id))
                    when(response.optString("status")){
                        "accepted" -> return@runCatching response
                        "failed","expired","unknown" -> kotlin.error(response.optString("error","History request failed"))
                    }
                    Thread.sleep(1000)
                }
                kotlin.error("History read timed out; try again")
            }
            done(result)
        }
    }
    fun ack(c: Context, project: String, alert: String) {
        if (alert.isEmpty()) return
        requests.execute { runCatching {
            RemoteApi(Settings.load(c) ?: kotlin.error("Not paired")).call("/ack", JSONObject().put("projectId",project).put("alertId",alert))
        } }
    }
}
class MonitorService : Service() {
    private val executor = Executors.newSingleThreadScheduledExecutor()
    private lateinit var nm: NotificationManager
    private var lastUpdateCheck = 0L
    private val seen = LinkedHashSet<String>()
    private var started = false
    override fun onBind(intent: Intent?): IBinder? = null
    override fun onCreate() {
        super.onCreate()
        nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel("monitor","Gateway connection",NotificationManager.IMPORTANCE_LOW))
        nm.createNotificationChannel(NotificationChannel("alerts","Task alerts",NotificationManager.IMPORTANCE_HIGH))
        nm.createNotificationChannel(NotificationChannel("updates","Application updates",NotificationManager.IMPORTANCE_DEFAULT))
        seen.addAll(Settings.prefs(this).getStringSet("seen-alerts", emptySet()) ?: emptySet())
    }
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        startForeground(1, Notification.Builder(this,"monitor").setSmallIcon(ai.rimeforge.remote.R.drawable.ic_remote)
            .setContentTitle("RimeForge Remote").setContentText("Monitoring paired workstation").setOngoing(true)
            .setContentIntent(openApp(this,"",1)).build())
        if (!started) {
            started = true
            executor.scheduleWithFixedDelay({ poll() },0,5,TimeUnit.SECONDS)
        }
        return START_NOT_STICKY
    }
    private fun poll() {
        try {
            val pairing = Settings.load(this) ?: throw IllegalStateException("Pair gateway first")
            val raw = RemoteApi(pairing).call("/projects")
            val list = JSONArray(raw)
            if(Settings.load(this)!=pairing)return // Do not publish an old account after re-pairing.
            Live.projects = list
            val cached=JSONArray()
            for(i in 0 until list.length()){
                val p=JSONObject(list.getJSONObject(i).toString());p.remove("messages");p.remove("command");p.remove("capabilities");p.remove("alerts");p.remove("completionId");p.put("state","disconnected");cached.put(p)
            }
            Settings.prefs(this).edit().putString(Live.cacheKey(pairing),cached.toString()).apply()
            Live.error = ""
            Live.changed = System.currentTimeMillis()
            for (i in 0 until list.length()) {
                val project = list.getJSONObject(i)
                val id = project.getString("id")
                val alerts = project.optJSONArray("alerts") ?: continue
                for (j in 0 until alerts.length()) {
                    val a = alerts.getJSONObject(j)
                    val aid = a.getString("id")
                    if (Live.visible && Live.selected == id && Live.selectedChat == project.optString("taskId") && a.optString("kind") in listOf("completed","awaiting_followup")) {
                        Live.ack(this,id,aid); continue
                    }
                    if (aid in seen) continue
                    if (!nm.areNotificationsEnabled()) continue
                    nm.notify(aid.hashCode(), Notification.Builder(this,"alerts").setSmallIcon(ai.rimeforge.remote.R.drawable.ic_remote)
                        .setContentTitle(project.optString("project","RimeForge"))
                        .setContentText(a.optString("text")).setAutoCancel(true)
                        .setContentIntent(openApp(this,id,aid.hashCode())).build())
                    seen.add(aid)
                }
            }
            while (seen.size > 500) seen.remove(seen.first())
            Settings.prefs(this).edit().putStringSet("seen-alerts",seen.toSet()).apply()
        } catch (e: Exception) {
            Live.error = e.message ?: "Gateway unreachable"
            Live.changed = System.currentTimeMillis()
        }
        val now = System.currentTimeMillis()
        if (now - lastUpdateCheck >= 30 * 60 * 1000L) {
            lastUpdateCheck = now
            Updates.schedule(this)
        }
    }
    override fun onTimeout(startId: Int, fgsType: Int) { stopSelf() }
    override fun onDestroy() {
        executor.shutdownNow()
        Live.error = "Monitoring stopped"
        Live.changed = System.currentTimeMillis()
        super.onDestroy()
    }
    companion object {
        fun openApp(c: Context,id: String,request: Int): PendingIntent = PendingIntent.getActivity(c,request,
            Intent(c,MainActivity::class.java).putExtra("project",id).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
}
