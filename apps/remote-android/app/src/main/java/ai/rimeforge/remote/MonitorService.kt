package ai.rimeforge.remote

import android.app.*
import android.content.Context
import android.content.Intent
import android.os.IBinder
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

internal object Live {
    @Volatile var projects=JSONArray()
        private set
    @Volatile var error="Not connected"
        private set
    @Volatile var selected=""
    @Volatile var selectedChat=""
    @Volatile var visible=false
    @Volatile var changed=0L
        private set
    private data class Snapshot(val entry:ConnectionEntry,val list:JSONArray,val error:String,val online:Boolean)
    private val snapshots=LinkedHashMap<String,Snapshot>()
    private val commands=mutableMapOf<String,java.util.concurrent.ExecutorService>()
    private val historyRequests=Executors.newFixedThreadPool(8)
    fun cacheKey(p:Pairing)="project-cache-"+sha256((p.address+":"+p.fingerprint+":"+p.token).toByteArray())
    fun projectKey(connection:String,raw:String)=ConnectionRouting.key(connection,raw)
    private fun cached(c:Context,p:Pairing)=runCatching{JSONArray(Settings.prefs(c).getString(cacheKey(p),"[]"))}.getOrDefault(JSONArray())
    private fun offline(list:JSONArray):JSONArray {
        val out=JSONArray()
        for(i in 0 until list.length()){
            val p=JSONObject(list.getJSONObject(i).toString())
            p.remove("messages");p.remove("command");p.remove("capabilities");p.remove("alerts");p.remove("completionId")
            p.put("state","disconnected");out.put(p)
        }
        return out
    }
    @Synchronized fun sync(c:Context):List<ConnectionEntry>{
        val all=Settings.entries(c)
        val enabled=all.filter{it.enabled}
        val ids=enabled.map{it.id}.toSet()
        var dirty=snapshots.keys.retainAll(ids)
        for(id in commands.keys.toList())if(id !in ids)commands.remove(id)?.shutdown()
        for(e in enabled){
            val old=snapshots[e.id]
            if(old==null||old.entry.pairing!=e.pairing){snapshots[e.id]=Snapshot(e,offline(cached(c,e.pairing)),"Connecting…",false);dirty=true}
            else if(old.entry!=e){snapshots[e.id]=old.copy(entry=e);dirty=true}
        }
        if(dirty||snapshots.isEmpty())rebuild()
        return enabled
    }
    fun restore(c:Context){runCatching{sync(c)}.onFailure{registryFailure(it)}}
    @Synchronized fun registryFailure(e:Throwable){
        snapshots.clear()
        for(worker in commands.values)worker.shutdown()
        commands.clear()
        rebuild();error=e.message?:"Connection registry unavailable"
    }
    @Synchronized fun status(id:String):String{
        val s=snapshots[id]?:return "Disconnected"
        val active=(0 until s.list.length()).count{s.list.optJSONObject(it)?.optString("state")!="disconnected"}
        return if(s.online)"Connected · $active active windows" else s.error
    }
    @Synchronized fun counts():Pair<Int,Int> = snapshots.values.count{it.online} to snapshots.size
    @Synchronized fun latest(e:ConnectionEntry):JSONArray? =
        snapshots[e.id]?.takeIf{it.online&&it.entry.pairing==e.pairing}?.list
    @Synchronized fun publish(c:Context,e:ConnectionEntry,list:JSONArray?,failure:String):Boolean{
        val current=Settings.entries(c).firstOrNull{it.id==e.id&&it.enabled&&it.pairing==e.pairing}?:return false
        val old=snapshots[e.id]?:return false
        if(old.entry.pairing!=e.pairing)return false
        if(list!=null){
            snapshots[e.id]=Snapshot(current,list,"",true)
            Settings.prefs(c).edit().putString(cacheKey(e.pairing),offline(list).toString()).apply()
        }else snapshots[e.id]=Snapshot(current,offline(old.list),failure,false)
        rebuild()
        return true
    }
    @Synchronized fun stopped(){
        for((id,s) in snapshots.toMap())snapshots[id]=s.copy(list=offline(s.list),error="Monitoring stopped",online=false)
        rebuild()
    }
    private fun rebuild(){
        val merged=JSONArray()
        for((id,s) in snapshots){
            for(i in 0 until s.list.length()){
                val p=JSONObject(s.list.getJSONObject(i).toString())
                val raw=p.optString("id")
                if(raw.isBlank())continue
                p.put("id",projectKey(id,raw)).put("connectionId",id).put("connectionName",s.entry.name)
                merged.put(p)
            }
        }
        projects=merged
        error=when{
            snapshots.isEmpty()->"No enabled connections"
            snapshots.values.none{it.online}->"All connections offline"
            else->""
        }
        changed=System.currentTimeMillis()
    }
    private data class Route(val entry:ConnectionEntry,val raw:String)
    @Synchronized private fun route(c:Context,project:String):Route{
        val (id,raw)=ConnectionRouting.parse(project)
        val entry=Settings.entries(c).firstOrNull{it.id==id&&it.enabled}?:error("Connection disabled or removed")
        val snap=snapshots[id]?:error("Connection unavailable")
        require(snap.online&&snap.entry.pairing==entry.pairing){"Connection offline"}
        require((0 until snap.list.length()).any{snap.list.optJSONObject(it)?.optString("id")==raw}){"Project no longer registered"}
        return Route(entry,raw)
    }
    private fun api(c:Context,r:Route):RemoteApi{
        require(Settings.entries(c).any{it.id==r.entry.id&&it.enabled&&it.pairing==r.entry.pairing}){"Connection changed; refresh and retry"}
        return RemoteApi(r.entry.pairing)
    }
    @Synchronized private fun worker(r:Route)=commands.getOrPut(r.entry.id){Executors.newSingleThreadExecutor()}
    fun command(c:Context,body:JSONObject,done:(String)->Unit){
        val r=runCatching{route(c,body.optString("projectId"))}.getOrElse{done(it.message?:"Connection unavailable");return}
        val payload=JSONObject(body.toString()).put("projectId",r.raw)
        runCatching{worker(r).execute{
            val result=runCatching{api(c,r).call("/commands",payload);"Command submitted"}
            done(result.getOrElse{it.message?:"Command outcome unknown; refresh before retrying"})
        }}.onFailure{done("Connection changed; refresh before retrying")}
    }
    fun readChat(c:Context,project:String,active:String,chat:String,offset:Int,done:(Result<JSONObject>)->Unit){
        val r=runCatching{route(c,project)}.getOrElse{done(Result.failure(it));return}
        historyRequests.execute{
            val result=runCatching{
                val api=api(c,r)
                val id=java.util.UUID.randomUUID().toString()
                api.call("/commands",JSONObject().put("id",id).put("projectId",r.raw).put("taskId",active)
                    .put("targetTaskId",chat).put("action","inspect").put("offset",offset))
                val until=android.os.SystemClock.elapsedRealtime()+40_000
                while(android.os.SystemClock.elapsedRealtime()<until){
                    require(Settings.entries(c).any{it.id==r.entry.id&&it.enabled&&it.pairing==r.entry.pairing}){"Connection changed"}
                    val response=JSONObject(api.call("/command?id="+id))
                    when(response.optString("status")){
                        "accepted"->return@runCatching response
                        "failed","expired","unknown"->error(response.optString("error","History request failed"))
                    }
                    Thread.sleep(1000)
                }
                error("History read timed out; try again")
            }
            done(result)
        }
    }
    fun ack(c:Context,project:String,alert:String){
        if(alert.isEmpty())return
        val r=runCatching{route(c,project)}.getOrNull()?:return
        runCatching{worker(r).execute{runCatching{api(c,r).call("/ack",JSONObject().put("projectId",r.raw).put("alertId",alert))}}}
    }
}
class MonitorService:Service(){
    private val executor=Executors.newScheduledThreadPool(Settings.maxConnections+1)
    private data class Poller(val entry:ConnectionEntry,val future:ScheduledFuture<*>)
    private val pollers=mutableMapOf<String,Poller>()
    private lateinit var nm:NotificationManager
    private var lastUpdateCheck=0L
    private val seen=LinkedHashSet<String>()
    private var started=false
    @Volatile private var stopped=false
    override fun onBind(intent:Intent?):IBinder?=null
    override fun onCreate(){
        super.onCreate()
        nm=getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel("monitor","Gateway connections",NotificationManager.IMPORTANCE_LOW))
        nm.createNotificationChannel(NotificationChannel("alerts","Task alerts",NotificationManager.IMPORTANCE_HIGH))
        nm.createNotificationChannel(NotificationChannel("updates","Application updates",NotificationManager.IMPORTANCE_DEFAULT))
        seen.addAll(Settings.prefs(this).getStringSet("seen-alerts-multi",emptySet())?:emptySet())
    }
    override fun onStartCommand(intent:Intent?,flags:Int,startId:Int):Int{
        startForeground(1,notification("Monitoring saved connections"))
        if(!started){
            started=true
            executor.scheduleWithFixedDelay({reconcile()},0,2,TimeUnit.SECONDS)
        }
        return START_NOT_STICKY
    }
    private fun notification(message:String)=Notification.Builder(this,"monitor").setSmallIcon(R.drawable.ic_remote)
        .setContentTitle("RimeForge Remote").setContentText(message).setOngoing(true).setContentIntent(openApp(this,"",1)).build()
    @Synchronized private fun reconcile(){
        if(stopped)return
        try{
            val enabled=Live.sync(this)
            val byId=enabled.associateBy{it.id}
            for((id,p) in pollers.toMap()){
                val e=byId[id]
                if(e==null||e.pairing!=p.entry.pairing){p.future.cancel(true);pollers.remove(id)}
            }
            for(e in enabled)if(e.id !in pollers){
                val cache=MobilePollCache()
                val future=executor.scheduleWithFixedDelay({poll(e,cache)},0,5,TimeUnit.SECONDS)
                pollers[e.id]=Poller(e,future)
            }
            val (online,total)=Live.counts()
            nm.notify(1,notification("$online / $total connections online"))
            val now=System.currentTimeMillis()
            if(now-lastUpdateCheck>=30*60*1000L){lastUpdateCheck=now;Updates.schedule(this)}
        }catch(e:Exception){
            for(p in pollers.values)p.future.cancel(true)
            pollers.clear();Live.registryFailure(e)
        }
    }
    private fun poll(e:ConnectionEntry,cache:MobilePollCache){
        try{
            val path=mobileProjectsPath(e.id,Live.selected,Live.visible)
            val reply=RemoteApi(e.pairing).projects(path,cache.validator(path))
            if(reply.unchanged){
                synchronized(this){
                    if(stopped)return
                    val latest=Live.latest(e)
                    if(latest==null)cache.clear() else alerts(e,latest)
                }
                return
            }
            val list=JSONArray(reply.body)
            synchronized(this){
                if(stopped||!Live.publish(this,e,list,"")){cache.clear();return}
                cache.update(path,reply.etag)
                alerts(e,list)
            }
        }catch(cause:Exception){
            cache.clear()
            synchronized(this){if(!stopped)runCatching{Live.publish(this,e,null,cause.message?:"Gateway unreachable")}}
        }
    }
    @Synchronized private fun alerts(e:ConnectionEntry,list:JSONArray){
        if(stopped||Settings.entries(this).none{it.id==e.id&&it.enabled&&it.pairing==e.pairing})return
        for(i in 0 until list.length()){
            val project=list.getJSONObject(i)
            val id=Live.projectKey(e.id,project.getString("id"))
            val alerts=project.optJSONArray("alerts")?:continue
            for(j in 0 until alerts.length()){
                val a=alerts.getJSONObject(j)
                val aid=a.getString("id")
                val key="$id/$aid"
                if(Live.visible&&Live.selected==id&&Live.selectedChat==project.optString("taskId")&&a.optString("kind") in listOf("completed","awaiting_followup")){
                    Live.ack(this,id,aid);continue
                }
                if(key in seen||!nm.areNotificationsEnabled())continue
                nm.notify(key,2,Notification.Builder(this,"alerts").setSmallIcon(R.drawable.ic_remote)
                    .setContentTitle(project.optString("project","RimeForge"))
                    .setContentText(a.optString("text")).setAutoCancel(true)
                    .setContentIntent(openApp(this,id,2,key)).build())
                seen.add(key)
            }
        }
        while(seen.size>1000)seen.remove(seen.first())
        Settings.prefs(this).edit().putStringSet("seen-alerts-multi",seen.toSet()).apply()
    }
    override fun onTimeout(startId:Int,fgsType:Int){stopSelf()}
    @Synchronized override fun onDestroy(){
        stopped=true
        for(p in pollers.values)p.future.cancel(true)
        pollers.clear();executor.shutdownNow();Live.stopped()
        super.onDestroy()
    }
    companion object{
        fun openApp(c:Context,id:String,request:Int,identity:String=id):PendingIntent=PendingIntent.getActivity(c,request,
            Intent(c,MainActivity::class.java).setData(android.net.Uri.Builder().scheme("rimeforge").authority("remote").appendPath(identity).build())
                .putExtra("project",id).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
}
