package ai.rimeforge.remote

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.InputType
import android.view.View
import android.view.WindowInsets
import android.widget.*
import org.json.JSONObject
import java.util.UUID

class MainActivity : Activity() {
    private val handler = Handler(Looper.getMainLooper())
    private lateinit var status: TextView
    private lateinit var projectList: LinearLayout
    private lateinit var detail: TextView
    private lateinit var transcript: TextView
    private lateinit var transcriptScroll: ScrollView
    private lateinit var prompt: EditText
    private lateinit var updateStatus: TextView
    private lateinit var installButton: Button
    private var lastProjects = ""
    private var lastDetail = ""
    private var selected = ""
    private var selectedProject: JSONObject? = null
    private var acked = ""
    private var lastOfferedUpdate = ""
    private var resumed = false
    private val bg = Color.rgb(15,23,35)
    private val fg = Color.rgb(224,236,246)
    private val muted = Color.rgb(156,181,204)
    private fun dp(n:Int) = (n * resources.displayMetrics.density).toInt()
    private fun label(s:String,size:Float=14f):TextView = TextView(this).apply { text=s;textSize=size;setTextColor(fg);setPadding(dp(6),dp(4),dp(6),dp(4)) }
    private fun button(s:String, action:()->Unit):Button = Button(this).apply { text=s;isAllCaps=false;setOnClickListener{action()} }
    private fun row():LinearLayout=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL}
    private fun col():LinearLayout=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
    private fun toast(s:String) { Toast.makeText(this,s,Toast.LENGTH_LONG).show() }
    override fun onCreate(savedInstanceState:Bundle?){
        super.onCreate(savedInstanceState)
        selected=savedInstanceState?.getString("selected") ?: intent.getStringExtra("project") ?: ""
        val root=col().apply{
            setBackgroundColor(bg)
            setPadding(dp(12),dp(8),dp(12),dp(8))
            setOnApplyWindowInsetsListener { view,insets ->
                if(android.os.Build.VERSION.SDK_INT>=30){
                    val bars=insets.getInsets(WindowInsets.Type.systemBars())
                    view.setPadding(dp(12)+bars.left,dp(8)+bars.top,dp(12)+bars.right,dp(8)+bars.bottom)
                }
                insets
            }
        }
        val header=row()
        header.addView(label("RIMEFORGE / REMOTE",21f),LinearLayout.LayoutParams(0,-2,1f))
        header.addView(button("Pair"){pair()})
        root.addView(header)
        status=label("Not connected").apply{setTextColor(muted)}
        root.addView(status)
        val horizontal=HorizontalScrollView(this)
        projectList=row();horizontal.addView(projectList);root.addView(horizontal,LinearLayout.LayoutParams(-1,-2))
        detail=label("Select a project",16f);root.addView(detail)
        transcript=label("",13f).apply{setTextIsSelectable(true)}
        transcriptScroll=ScrollView(this).apply{addView(transcript)}
        root.addView(transcriptScroll,LinearLayout.LayoutParams(-1,0,1f))
        prompt=EditText(this).apply{
            hint="Send instructions to the selected project"
            setTextColor(fg);setHintTextColor(muted);minLines=2;maxLines=4
            inputType=InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
        }
        root.addView(prompt)
        val actions=row()
        for((title,action) in listOf("New" to "new","Queue" to "queue","Shove" to "shove","Stop" to "stop")){
            actions.addView(button(title){submit(action)},LinearLayout.LayoutParams(0,-2,1f))
        }
        root.addView(actions)
        val updates=row()
        updateStatus=label(Updates.status,12f)
        updates.addView(updateStatus,LinearLayout.LayoutParams(0,-2,1f))
        updates.addView(button("Check"){Updates.schedule(this,true)})
        installButton=button("Install"){installUpdate()}
        updates.addView(installButton)
        root.addView(updates)
        val options=row()
        val auto=Switch(this).apply {
            text="Auto-update";setTextColor(fg);isChecked=Settings.prefs(this@MainActivity).getBoolean("auto-update",true)
            setOnCheckedChangeListener{_,enabled->Settings.prefs(this@MainActivity).edit().putBoolean("auto-update",enabled).apply();if(enabled)Updates.schedule(this@MainActivity)}
        }
        options.addView(auto,LinearLayout.LayoutParams(0,-2,1f))
        options.addView(button("Disconnect"){stopService(Intent(this,MonitorService::class.java));Live.projects=org.json.JSONArray();selected="";selectedProject=null;Live.selected="";lastProjects="";render()})
        root.addView(options)
        setContentView(root)
        if(android.os.Build.VERSION.SDK_INT>=33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS),12)
        if(Settings.load(this)!=null)startMonitor()
        Updates.schedule(this)
    }
    private fun startMonitor(){startForegroundService(Intent(this,MonitorService::class.java))}
    private fun pair(){
        val previous=Settings.load(this)
        val body=col().apply{setPadding(dp(12),0,dp(12),0)}
        fun field(h:String,v:String="",secret:Boolean=false):EditText=EditText(this).apply{
            hint=h;setText(v);isSingleLine=true
            if(secret)inputType=InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            body.addView(this)
        }
        val address=field("Public IP or hostname[:port]",previous?.address?.removePrefix("https://") ?: "")
        val fingerprint=field("Certificate SHA-256",previous?.fingerprint ?: "")
        val token=field("Pairing token",previous?.token ?: "",true)
        val dialog=AlertDialog.Builder(this).setTitle("Pair workstation").setMessage("Enter the public or LAN IP shown by the gateway, plus its token and fingerprint. Port 8789 is the default. Encryption is automatic; no domain or HTTPS setup is needed. Verify the fingerprint on your workstation.")
            .setView(body).setNegativeButton("Cancel",null).setPositiveButton("Connect",null).create()
        dialog.setOnShowListener{dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener{
            runCatching{
                Settings.save(this,Pairing(address.text.toString().trim().trimEnd('/'),fingerprint.text.toString().trim().lowercase(),token.text.toString().trim().lowercase()))
                selected="";Live.selected="";selectedProject=null;Live.projects=org.json.JSONArray()
                stopService(Intent(this,MonitorService::class.java));startMonitor();dialog.dismiss()
            }.onFailure{toast(it.message ?: "Invalid pairing")}
        }}
        dialog.show()
        // show() invokes onShow; positive button retains the dialog on invalid input.
    }
    private fun installUpdate(){runCatching{Updates.install(this)}.onFailure{toast(it.message ?: "Update unavailable")}}
    private fun submit(action:String){
        val p=selectedProject ?: run{toast("Select a project");return}
        if(Live.error.isNotBlank() || p.optString("state")=="disconnected"){toast("Desktop disconnected");return}
        val text=prompt.text.toString().trim()
        if(action!="stop" && text.isEmpty()){toast("Enter instructions");return}
        val send={
            val body=JSONObject().put("id",UUID.randomUUID().toString()).put("projectId",p.getString("id"))
                .put("taskId",p.optString("taskId")).put("action",action).put("prompt",if(action=="stop")"" else text)
            Live.command(this,body){result->runOnUiThread{
                toast(result)
                if(result=="Command submitted" && prompt.text.toString().trim()==text && action!="stop")prompt.setText("")
            }}
        }
        if(action=="stop" || action=="shove" || action=="new"){
            AlertDialog.Builder(this).setTitle(action.replaceFirstChar{it.uppercase() }+" · "+p.optString("project"))
                .setMessage(if(action=="stop")"Request cancellation of this chat?" else "Send these instructions to this exact desktop chat?")
                .setNegativeButton("Cancel",null).setPositiveButton("Confirm"){_,_->send()}.show()
        } else send()
    }
    private val tick=object:Runnable{
        override fun run(){if(!resumed)return;render();handler.postDelayed(this,1000)}
    }
    override fun onResume(){super.onResume();resumed=true;Live.visible=true;Live.selected=selected;handler.removeCallbacks(tick);handler.post(tick)}
    override fun onPause(){resumed=false;Live.visible=false;handler.removeCallbacks(tick);super.onPause()}
    override fun onNewIntent(intent:Intent){super.onNewIntent(intent);setIntent(intent);intent.getStringExtra("project")?.takeIf{it.isNotBlank()}?.let{select(it)}}
    override fun onSaveInstanceState(out:Bundle){out.putString("selected",selected);super.onSaveInstanceState(out)}
    private fun select(id:String){selected=id;Live.selected=id;lastDetail="";lastProjects="";acked="";render()}
    private fun render(){
        status.text=if(Live.error.isBlank())"Connected · "+Live.projects.length()+" projects" else Live.error
        val list=Live.projects
        val items=(0 until list.length()).map{list.getJSONObject(it)}
        if(selected.isEmpty()&&items.isNotEmpty()){selected=items.first().getString("id");Live.selected=selected}
        val key=items.joinToString("|"){it.optString("id")+":"+it.optString("project")+":"+it.optString("state")+":"+(it.optString("id")==selected)}
        if(key!=lastProjects){
            lastProjects=key;projectList.removeAllViews()
            for(p in items){
                val id=p.getString("id")
                projectList.addView(button((if(id==selected)"● " else "")+p.optString("project")+" · "+p.optString("state").replace('_',' ')){select(id)})
            }
        }
        selectedProject=items.firstOrNull{it.optString("id")==selected}
        val p=selectedProject
        if(p==null){detail.text="Select a project";transcript.text="";lastDetail=""}
        else{
            val age=(System.currentTimeMillis()-p.optLong("lastActivity",System.currentTimeMillis())).coerceAtLeast(0)/1000
            val cmd=p.optJSONObject("command")
            detail.text=p.optString("project")+" · "+p.optString("state").replace('_',' ')+"\n"+p.optString("title")+"\nLast activity: "+age+"s · Queue: "+p.optInt("queued")+(if(cmd!=null)"\nCommand: "+cmd.optString("status")+" "+cmd.optString("error") else "")
            val messages=p.optJSONArray("messages")
            val content=buildString{if(messages!=null)for(i in 0 until messages.length()){
                val m=messages.getJSONObject(i);append(m.optString("kind").uppercase());append("\n");append(m.optString("text"));append("\n\n")
            }}
            if(content!=lastDetail){
                val nearBottom=transcriptScroll.getChildAt(0).height-transcriptScroll.height-transcriptScroll.scrollY<dp(100)
                lastDetail=content;transcript.text=content
                if(nearBottom)transcriptScroll.post{transcriptScroll.fullScroll(View.FOCUS_DOWN)}
            }
            val completion=p.optString("completionId")
            if(resumed&&completion.isNotBlank()&&completion!=acked){acked=completion;Live.ack(this,p.getString("id"),completion)}
        }
        updateStatus.text=Updates.status
        installButton.visibility=if(Updates.status.contains("downloaded"))View.VISIBLE else View.GONE
        if(resumed&&Settings.prefs(this).getBoolean("auto-update",true)&&Updates.status.contains("downloaded")&&Updates.status!=lastOfferedUpdate){
            lastOfferedUpdate=Updates.status
            AlertDialog.Builder(this).setTitle("Update ready").setMessage(Updates.status+"\nAndroid will ask you to confirm installation.")
                .setNegativeButton("Later",null).setPositiveButton("Update"){_,_->installUpdate()}.show()
        }
    }
}
