package ai.rimeforge.remote

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.view.Gravity
import android.view.View
import android.view.inputmethod.BaseInputConnection
import android.view.inputmethod.InputMethodManager
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import android.widget.*
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

class MainActivity : Activity() {
    private val handler=Handler(Looper.getMainLooper())
    private val bg=Color.rgb(17,19,23)
    private val surface=Color.rgb(29,32,38)
    private val accent=Color.rgb(156,184,213)
    private val fg=Color.rgb(228,230,233)
    private val muted=Color.rgb(154,161,171)
    private lateinit var root:LinearLayout
    private lateinit var body:LinearLayout
    private lateinit var title:TextView
    private lateinit var subtitle:TextView
    private lateinit var settingsBtn:TextView
    private lateinit var back:TextView
    private lateinit var messages:LinearLayout
    private lateinit var scroll:ScrollView
    private lateinit var composer:EditText
    private lateinit var richMarkdown:RichMarkdown
    private lateinit var composerExtras:LinearLayout
    private lateinit var header:LinearLayout
    private lateinit var chatInfo:LinearLayout
    private var keyboardVisible=false
    private lateinit var chatStatus:TextView
    private lateinit var older:TextView
    private var screen="projects"
    private var botMode=false
    private fun isBot(p:JSONObject?)=p?.optString("kind")=="openbot"
    private var projectId=""
    private var chatId=""
    private var draft=false
    private var resumed=false
    private var listKey=""
    private var transcriptKey=""
    private var query=""
    private var history=JSONArray()
    private var historyOffset=0
    private var historyTotal=0
    private var historyLoading=false
    private var historyError=""
    private var historyEpoch=0L
    private var pendingNew=false
    private var oldActive=""
    private var lastOfferedUpdate=""
    private var lastAcknowledged=""
    private val collapsed=HashSet<String>()
    private lateinit var voice: OfflineVoice
    private lateinit var speech: LocalSpeech
    private var dictationEpoch=0L
    private lateinit var mic:TextView
    private lateinit var modeBar:LinearLayout
    private var modeKey=""
    private var speechDialog:AlertDialog?=null
    private fun dp(n:Int)=(n*resources.displayMetrics.density).toInt()
    private fun col()=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
    private fun row()=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL;gravity=Gravity.CENTER_VERTICAL}
    private fun shape(color:Int,radius:Int=12,stroke:Int?=null)=GradientDrawable().apply{
        setColor(color);cornerRadius=dp(radius).toFloat();if(stroke!=null)setStroke(dp(1),stroke)
    }
    private fun text(s:String,size:Float=14f,color:Int=fg,bold:Boolean=false)=TextView(this).apply{
        text=s;textSize=size;setTextColor(color);typeface=Typeface.create(if(bold)"sans-serif-medium" else "sans-serif",Typeface.NORMAL)
        setLineSpacing(dp(1).toFloat(),1.08f)
    }
    private fun button(s:String,primary:Boolean=false,run:()->Unit)=text(s,13f,if(primary)bg else accent,true).apply{
        gravity=Gravity.CENTER;minHeight=dp(44);setPadding(dp(12),dp(8),dp(12),dp(8))
        background=shape(if(primary)accent else surface,8,if(primary)null else Color.rgb(56,61,70));isClickable=true;setOnClickListener{run()}
    }
    private fun space(parent:LinearLayout,n:Int=8){parent.addView(View(this),LinearLayout.LayoutParams(-1,dp(n)))}
    private fun pad(v:View,n:Int=12){v.setPadding(dp(n),dp(n),dp(n),dp(n))}
    private fun toast(s:String){Toast.makeText(this,s,Toast.LENGTH_LONG).show()}
    private fun projects():List<JSONObject> = Live.projects.let{a->(0 until a.length()).map{a.getJSONObject(it)}}
    private fun project()=projects().firstOrNull{it.optString("id")==projectId}
    private fun active(p:JSONObject?)=p?.optString("taskId") ?: ""
    private fun statusName(s:String)=s.replace('_',' ').replaceFirstChar{it.uppercase()}
    private fun statusColor(s:String)=when(s){"disconnected","error"->Color.rgb(247,126,126);"possibly_stalled","awaiting_approval"->Color.rgb(246,190,100);"completed","awaiting_followup"->Color.rgb(111,212,167);"streaming"->accent;else->muted}
    override fun onCreate(savedInstanceState:Bundle?){
        super.onCreate(savedInstanceState)
        voice=OfflineVoice(applicationContext)
        speech=LocalSpeech(applicationContext)
        window.statusBarColor=bg;window.navigationBarColor=bg
        WindowCompat.setDecorFitsSystemWindows(window,false)
        richMarkdown=RichMarkdown(this,fg,surface,accent,Color.rgb(68,78,91))
        root=col().apply{setBackgroundColor(bg);pad(this,14)}
        ViewCompat.setOnApplyWindowInsetsListener(root){v,insets->
            val safe=insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val ime=insets.getInsets(WindowInsetsCompat.Type.ime())
            keyboardVisible=insets.isVisible(WindowInsetsCompat.Type.ime())
            v.setPadding(dp(14)+maxOf(safe.left,ime.left),dp(10)+safe.top,dp(14)+maxOf(safe.right,ime.right),dp(8)+maxOf(safe.bottom,ime.bottom))
            updateKeyboardLayout()
            insets
        }
        val top=row();header=top
        back=button("‹"){navigateBack()};top.addView(back);top.addView(View(this),LinearLayout.LayoutParams(dp(10),1))
        val headings=col();title=text("RimeForge",21f,fg,true);subtitle=text("",12f,muted)
        headings.addView(title);headings.addView(subtitle);top.addView(headings,LinearLayout.LayoutParams(0,-2,1f))
        settingsBtn=button("Settings"){settings()};top.addView(settingsBtn);root.addView(top);space(root,14)
        body=col();root.addView(body,LinearLayout.LayoutParams(-1,0,1f));setContentView(root);ViewCompat.requestApplyInsets(root)
        if(android.os.Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS),12)
        Live.restore(this)
        if(runCatching{Settings.entries(this).any{it.enabled}}.getOrDefault(false))startMonitor()
        botMode=savedInstanceState?.getBoolean("botMode")?:false
        val initial=savedInstanceState?.getString("projectId")?:intent.getStringExtra("project")?:""
        if(initial.isNotEmpty()){
            projectId=initial
            if(savedInstanceState?.getString("screen")=="chat"){
                openChat(savedInstanceState.getString("chatId").orEmpty(),savedInstanceState.getBoolean("draft"))
                composer.setText(savedInstanceState.getString("composer").orEmpty())
                composer.setSelection(composer.text.length)
                pendingNew=savedInstanceState.getBoolean("pendingNew")
                oldActive=savedInstanceState.getString("oldActive").orEmpty()
                render()
            }else showChats()
        }else showProjects()
        Updates.schedule(this)
    }
    private fun startMonitor(){startForegroundService(Intent(this,MonitorService::class.java))}
    private fun updateKeyboardLayout(){
        val compact=screen=="chat"&&keyboardVisible&&resources.configuration.screenHeightDp<480
        if(::header.isInitialized)header.visibility=if(compact)View.GONE else View.VISIBLE
        if(screen=="chat"){
            if(::chatInfo.isInitialized)chatInfo.visibility=if(compact)View.GONE else View.VISIBLE
            if(::composerExtras.isInitialized)composerExtras.visibility=if(keyboardVisible)View.GONE else View.VISIBLE
            if(::composer.isInitialized){
                composer.minLines=if(compact)1 else 2
                composer.maxLines=if(compact)2 else 4
            }
        }
    }
    private fun resetBody(){body.removeAllViews();updateKeyboardLayout();listKey="";transcriptKey="";back.visibility=if(screen=="projects")View.GONE else View.VISIBLE}
    private fun listScroll():LinearLayout {
        val list=col();val sv=ScrollView(this).apply{isFillViewport=true;addView(list)}
        body.addView(sv,LinearLayout.LayoutParams(-1,0,1f));return list
    }
    private lateinit var list:LinearLayout
    private fun showProjects(){
        screen="projects";Live.visible=false;projectId="";chatId="";draft=false;Live.selected="";Live.selectedChat=""
        historyEpoch++;resetBody();title.text="RimeForge"
        val tabs=row()
        tabs.addView(button("AI Chats",!botMode){if(botMode){botMode=false;showProjects()}},LinearLayout.LayoutParams(0,-2,1f))
        tabs.addView(View(this),LinearLayout.LayoutParams(dp(8),1))
        tabs.addView(button("OpenBot",botMode){if(!botMode){botMode=true;showProjects()}},LinearLayout.LayoutParams(0,-2,1f))
        body.addView(tabs);space(body,8)
        val tools=row();if(!botMode){tools.addView(button("Open / create project"){projectPicker()},LinearLayout.LayoutParams(0,-2,1f));tools.addView(View(this),LinearLayout.LayoutParams(dp(8),1))};tools.addView(button("Connections"){connections()},LinearLayout.LayoutParams(0,-2,1f));body.addView(tools);space(body,12)
        list=listScroll();render()
    }
    private fun showChats(){
        project()?.let{botMode=isBot(it)}
        screen="chats";Live.visible=false;chatId="";draft=false;Live.selected=projectId;Live.selectedChat=""
        historyEpoch++;resetBody();query=""
        val tools=row();val filter=EditText(this).apply{hint="Search chats";setSingleLine();textSize=14f;setTextColor(fg);setHintTextColor(muted);background=shape(surface);pad(this,10)}
        tools.addView(filter,LinearLayout.LayoutParams(0,-2,1f));tools.addView(View(this),LinearLayout.LayoutParams(dp(8),1))
        tools.addView(button("+ New chat",true){openChat("",true)});body.addView(tools);space(body)
        filter.addTextChangedListener(object:TextWatcher{
            override fun beforeTextChanged(s:CharSequence?,start:Int,count:Int,after:Int){}
            override fun onTextChanged(s:CharSequence?,start:Int,before:Int,count:Int){query=s?.toString().orEmpty();listKey="";render()}
            override fun afterTextChanged(s:Editable?){}
        })
        list=listScroll();render()
    }
    private fun card(parent:LinearLayout,heading:String,caption:String,state:String,run:()->Unit){
        val v=col().apply{background=shape(surface,8,Color.rgb(50,54,62));pad(this,12);isClickable=true;setOnClickListener{run()}}
        val top=row();top.addView(text(heading,16f,fg,true),LinearLayout.LayoutParams(0,-2,1f))
        top.addView(text(statusName(state),12f,statusColor(state),true));v.addView(top)
        if(caption.isNotBlank()){space(v,5);v.addView(text(caption,13f,muted))}
        parent.addView(v);space(parent)
    }
    private fun renderProjects(){
        val all=projects().filter{isBot(it)==botMode}
        val p=all.filter{it.optString("state")!="disconnected"}
        val offline=all.size-p.size
        title.text=if(botMode)"OpenBot" else "Projects";val (online,total)=Live.counts()
        subtitle.text=if(total>0)"$online/$total connections online · ${p.size} active" else Live.error
        val key="$offline|"+p.joinToString("|"){it.optString("id")+it.optString("state")+it.optString("title")+it.optString("workstation")+it.optString("connectionName")+it.optString("chats").hashCode()}
        if(key==listKey&&list.childCount>0)return;listKey=key;list.removeAllViews()
        if(p.isEmpty())list.addView(text(if(botMode)"No connected OpenBot assistants." else "No connected projects. Open RimeForge on a paired workstation.",15f,muted))
        for((_,windows) in p.groupBy{it.optString("connectionId")+"/"+it.optString("workstationId").ifBlank{it.optString("workstation")}}.toSortedMap()){
            val first=windows.first()
            list.addView(text(first.optString("connectionName")+" · "+first.optString("workstation"),13f,muted,true));space(list,6)
            for(item in windows.sortedWith(compareBy({it.optString("project").lowercase()},{it.optString("id")}))){
                val id=item.optString("id")
                val duplicateName=windows.count{it.optString("project")==item.optString("project")}>1
                val summary=listOf(if(duplicateName)"Window "+id.substringAfter('/').take(8) else "",item.optString("title"),"${item.optJSONArray("chats")?.length() ?: 0} saved chats").filter{it.isNotBlank()}.joinToString(" · ")
                card(list,item.optString("project"),summary,item.optString("state")){projectId=id;showChats()}
            }
        }
        if(offline>0){space(list,8);list.addView(text("$offline disconnected registrations hidden",12f,muted))}
    }
    private fun chatItems(p:JSONObject):List<JSONObject>{
        val saved=p.optJSONArray("chats") ?: JSONArray()
        val out=(0 until saved.length()).map{saved.getJSONObject(it)}.toMutableList()
        val id=active(p)
        if(id.isNotBlank()){
            out.removeAll{it.optString("id")==id}
            out.add(0,JSONObject().put("id",id).put("title",p.optString("title","Current chat")).put("status",p.optString("state")).put("active",true))
        }
        return out
    }
    private fun renderChats(){
        val p=project();title.text=p?.optString("project") ?: "Chats"
        subtitle.text=if(p==null)"Project offline" else p.optString("connectionName")+" · "+p.optString("workstation")+" · "+statusName(p.optString("state"))
        val chats=if(p==null)emptyList() else chatItems(p).filter{it.optString("title").contains(query,true)}
        val key=chats.joinToString("|"){it.toString()}
        if(key==listKey&&list.childCount>0)return;listKey=key;list.removeAllViews()
        if(chats.isEmpty())list.addView(text("No matching saved chats. History may still be synchronizing.",14f,muted))
        for(c in chats){
            val id=c.optString("id");val isActive=c.optBoolean("active")
            val desc=if(isActive)"Live desktop chat" else c.optLong("updatedAt").takeIf{it>0}?.let{java.text.DateFormat.getDateTimeInstance().format(java.util.Date(it))} ?: "Saved chat"
            card(list,c.optString("title").ifBlank{"Untitled chat"},desc,c.optString("status","saved")){openChat(id,false)}
        }
    }
    private fun openChat(id:String,isDraft:Boolean){
        speechDialog?.dismiss();speech.stop();modeKey=""
        screen="chat";Live.visible=resumed;chatId=id;draft=isDraft;pendingNew=false;oldActive="";Live.selected=projectId;Live.selectedChat=chatId
        historyEpoch++;history=JSONArray();historyOffset=0;historyTotal=0;historyLoading=false;historyError="";collapsed.clear();resetBody()
        val info=row();chatInfo=info;chatStatus=text("",12f,muted);info.addView(chatStatus,LinearLayout.LayoutParams(0,-2,1f));if(!isBot(project()))info.addView(button("Controls"){desktopControls()});body.addView(info);space(body,6)
        older=button("Load earlier messages"){loadHistory()};body.addView(older);older.visibility=View.GONE
        messages=col();scroll=ScrollView(this).apply{addView(messages)};body.addView(scroll,LinearLayout.LayoutParams(-1,0,1f))
        space(body,8)
        composerExtras=col()
        modeBar=row();composerExtras.addView(modeBar);space(composerExtras,6)
        composerExtras.addView(button(if(isBot(project()))"Reference AI chat" else "Reference OpenBot chat"){referenceChat()});space(composerExtras,6)
        body.addView(composerExtras)
        body.addView(createComposer());space(body,6)
        val actions=row()
        mic=button("Dictate"){dictate()};actions.addView(mic);actions.addView(View(this),LinearLayout.LayoutParams(dp(6),1))
        for((label,action) in if(isBot(project()))listOf("Stop" to "stop") else listOf("Shove" to "shove","Stop" to "stop")){
            actions.addView(button(label){send(action)},LinearLayout.LayoutParams(0,-2,1f))
            actions.addView(View(this),LinearLayout.LayoutParams(dp(6),1))
        }
        actions.addView(button("Send",true){send("send")},LinearLayout.LayoutParams(0,-2,1f))
        body.addView(actions)
        updateKeyboardLayout()
        if(!draft&&chatId!=active(project()))loadHistory()
        render()
    }
    /** Markdown stays editable as source; Preview uses the exact transcript renderer. */
    private fun createComposer():LinearLayout {
        val panel=col().apply{background=shape(surface,14,Color.rgb(56,61,70))}
        composer=EditText(this).apply{
            hint=if(isBot(project()))"Message OpenBot" else "Message RimeForge"
            setTextColor(fg);setHintTextColor(muted);textSize=15f
            inputType=InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
            imeOptions=android.view.inputmethod.EditorInfo.IME_FLAG_NO_EXTRACT_UI
            minLines=2;maxLines=4;gravity=Gravity.TOP or Gravity.START
            background=null;pad(this,12)
        }
        val preview=text("",15f,fg).apply{pad(this,12)}
        val previewScroll=ScrollView(this).apply{addView(preview);visibility=View.GONE}
        panel.addView(composer)
        panel.addView(previewScroll,LinearLayout.LayoutParams(-1,dp(132)))
        val rule=View(this).apply{setBackgroundColor(Color.rgb(56,61,70))}
        panel.addView(rule,LinearLayout.LayoutParams(-1,dp(1)))
        val toolbar=row()
        val formats=row()
        val scroller=HorizontalScrollView(this).apply{
            isHorizontalScrollBarEnabled=true
            addView(formats)
        }
        toolbar.addView(scroller,LinearLayout.LayoutParams(0,-2,1f))
        fun formatButton(label:String,description:String,style:Int=Typeface.NORMAL,action:()->Unit):TextView {
            return text(label,13f,accent,true).apply{
                gravity=Gravity.CENTER;minWidth=dp(48);minHeight=dp(48)
                setPadding(dp(10),0,dp(10),0)
                setTypeface(typeface,style)
                contentDescription=description
                val highlight=android.util.TypedValue()
                if(theme.resolveAttribute(android.R.attr.selectableItemBackground,highlight,true))setBackgroundResource(highlight.resourceId)
                isFocusable=true;setOnClickListener{action()}
            }
        }
        val ime=getSystemService(INPUT_METHOD_SERVICE) as InputMethodManager
        var showingPreview=false
        fun selection():Triple<String,Int,Int>{
            val source=composer.text.toString()
            val a=composer.selectionStart.takeIf{it>=0}?:source.length
            val b=composer.selectionEnd.takeIf{it>=0}?:a
            return Triple(source,minOf(a,b),maxOf(a,b))
        }
        fun applyEdit(edit:MarkdownEditing.Edit){
            composer.text.replace(edit.start,edit.end,edit.replacement)
            composer.requestFocus()
            composer.setSelection(edit.selectionStart,edit.selectionEnd)
        }
        fun wrap(left:String,right:String){
            val (source,a,b)=selection();applyEdit(MarkdownEditing.wrap(source,a,b,left,right))
        }
        fun prefix(value:String){
            val (source,a,b)=selection();applyEdit(MarkdownEditing.prefixLines(source,a,b,value))
        }
        fun block(value:(String)->Pair<String,Int>){
            val (source,a,b)=selection()
            val (insert,cursor)=value(source.substring(a,b))
            applyEdit(MarkdownEditing.insertBlock(source,a,b,insert,cursor))
        }
        fun add(label:String,description:String,style:Int=Typeface.NORMAL,action:()->Unit){
            formats.addView(formatButton(label,description,style,action))
        }
        add("B","Bold",Typeface.BOLD){wrap("**","**")}
        add("Italic","Italic",Typeface.ITALIC){wrap("*","*")}
        add("Strike","Strikethrough"){wrap("~~","~~")}
        add("Code","Inline code"){wrap("`","`")}
        add("Code block","Fenced code block"){block{selected->"```\n"+selected+"\n```" to 4}}
        add("List","Bulleted list"){prefix("- ")}
        add("1.","Numbered list"){prefix("1. ")}
        add("Task","Checklist"){prefix("- [ ] ")}
        add("Quote","Block quote"){prefix("> ")}
        add("Heading","Heading"){prefix("## ")}
        add("Link","Markdown link"){wrap("[","](https://)")}
        add("Table","Insert Markdown table"){block{selected->
            val header=selected.lineSequence().firstOrNull().orEmpty().ifBlank{"Column 1"}.replace("|","\\|")
            // Preserve a multi-line selection rather than silently dropping it.
            val rest=selected.lineSequence().drop(1).joinToString("\n")
            "| "+header+" | Column 2 |\n| --- | --- |\n|  |  |"+(if(rest.isBlank())"" else "\n\n"+rest) to 2
        }}
        lateinit var toggle:TextView
        toggle=formatButton("Preview","Preview formatted message"){
            showingPreview=!showingPreview
            if(showingPreview){
                ime.hideSoftInputFromWindow(composer.windowToken,0)
                composer.visibility=View.GONE;scroller.visibility=View.INVISIBLE
                previewScroll.visibility=View.VISIBLE
                richMarkdown.render(preview,composer.text.toString().ifBlank{"Nothing to preview"})
            }else{
                previewScroll.visibility=View.GONE;composer.visibility=View.VISIBLE;scroller.visibility=View.VISIBLE
                composer.requestFocus();ime.showSoftInput(composer,InputMethodManager.SHOW_IMPLICIT)
            }
            toggle.text=if(showingPreview)"Edit" else "Preview"
            toggle.contentDescription=if(showingPreview)"Edit message source" else "Preview formatted message"
        }
        toolbar.addView(toggle);panel.addView(toolbar)
        composer.addTextChangedListener(object:TextWatcher{
            private var newline=-1
            private var editing=false
            override fun beforeTextChanged(s:CharSequence?,start:Int,count:Int,after:Int){}
            override fun onTextChanged(s:CharSequence?,start:Int,before:Int,count:Int){
                newline=if(!editing&&before==0&&count==1&&s?.getOrNull(start)=='\n')start else -1
            }
            override fun afterTextChanged(s:Editable?){
                if(s==null||editing)return
                val at=newline;newline=-1
                if(at>=0&&BaseInputConnection.getComposingSpanStart(s)<0){
                    val edit=MarkdownEditing.continuation(s.toString(),at)
                    if(edit!=null){
                        editing=true
                        try{
                            s.replace(edit.start,edit.end,edit.replacement)
                            composer.setSelection(edit.selectionStart)
                        }finally{editing=false}
                    }
                }
                if(showingPreview)richMarkdown.render(preview,s.toString().ifBlank{"Nothing to preview"})
            }
        })
        return panel
    }

    private fun loadHistory(){
        val p=project() ?: return
        if(draft||chatId.isBlank()||historyLoading)return
        historyLoading=true;historyError="";val epoch=historyEpoch;val offset=historyOffset;val pid=projectId;val cid=chatId
        Live.readChat(applicationContext,pid,active(p),cid,offset){result->runOnUiThread{
            if(epoch!=historyEpoch||screen!="chat"||chatId!=cid||projectId!=pid)return@runOnUiThread
            historyLoading=false
            result.onSuccess{response->
                val page=response.optJSONArray("history") ?: JSONArray()
                val merged=JSONArray()
                for(i in 0 until page.length())merged.put(page.getJSONObject(i))
                for(i in 0 until history.length())merged.put(history.getJSONObject(i))
                history=merged;historyOffset+=page.length();historyTotal=response.optInt("total")
            }.onFailure{historyError=it.message ?: "History unavailable"}
            transcriptKey="";render()
        }}
    }
    private fun renderChat(){
        val p=project()
        if(isBot(p))modeBar.visibility=View.GONE else {modeBar.visibility=View.VISIBLE;renderModeBar(p)}
        if(pendingNew&&p!=null&&active(p).isNotBlank()&&active(p)!=oldActive){
            chatId=active(p);Live.selectedChat=chatId;draft=false;pendingNew=false
        }
        val live=p!=null&&chatId.isNotBlank()&&chatId==active(p)&&!draft
        title.text=if(draft)"New chat" else if(live)p?.optString("title")?.take(60).orEmpty().ifBlank{"Current chat"} else p?.let{chatItems(it).firstOrNull{c->c.optString("id")==chatId}?.optString("title")}?.take(60) ?: "Saved chat"
        subtitle.text=p?.let{it.optString("connectionName")+" · "+it.optString("project")} ?: "Project offline"
        val cmd=p?.optJSONObject("command")
        if(pendingNew&&cmd?.optString("status") in listOf("failed","expired","unknown"))pendingNew=false
        chatStatus.text=when{
            pendingNew->"Starting new chat…"
            draft->"Draft · send your first prompt"
            live->statusName(p!!.optString("state"))+" · last activity "+((System.currentTimeMillis()-p.optLong("lastActivity")).coerceAtLeast(0)/1000)+"s · queue "+p.optInt("queued")
            historyLoading->"Loading saved chat…"
            historyError.isNotBlank()->historyError
            else->"Saved chat · read-only until resumed"
        }+(if(cmd!=null&&cmd.optString("status") in listOf("queued","claimed","failed","unknown","expired"))" · "+cmd.optString("status")+" "+cmd.optString("error") else "")
        val data=if(live)p!!.optJSONArray("messages") ?: JSONArray() else history
        older.visibility=if(!draft&&!historyLoading&&(historyError.isNotBlank()||(!live&&historyOffset<historyTotal)))View.VISIBLE else View.GONE
        older.text=if(historyError.isNotBlank())"Retry history" else "Load earlier messages (${historyOffset}/${historyTotal})"
        val key=data.toString()+":"+draft+":"+p?.optString("pendingKind")+":"+p?.optLong("pendingTs")
        if(key!=transcriptKey){
            val nearBottom=messages.height-scroll.height-scroll.scrollY<dp(100)
            transcriptKey=key;messages.removeAllViews()
            if(data.length()==0)messages.addView(text(if(draft)"Start a new conversation in this project." else if(historyLoading)"Loading…" else "No messages yet.",15f,muted))
            for(i in 0 until data.length()){
                val m=data.getJSONObject(i)
                val kind=m.optString("kind")
                val raw=m.optString("text")
                if(raw.isBlank())continue
                val isUser=kind in listOf("task","user_feedback","user_feedback_diff")
                val isText=kind in listOf("text","completion_result","task","user_feedback","user_feedback_diff","error")
                val box=col().apply{background=shape(if(isUser)Color.rgb(35,44,55) else if(isText)bg else surface,8);pad(this,10)}
                val id=m.optString("ts")+":"+kind
                val head=text(if(isUser)"YOU" else if(kind=="error")"ERROR" else if(isText){if(isBot(p))"OPENBOT" else "RIMEFORGE"} else statusName(kind),11f,if(isUser)accent else muted,true)
                val pending=live&&p?.optLong("pendingTs")==m.optLong("ts")&&p.optString("pendingKind").isNotBlank()
                if(kind=="followup"){
                    val q=runCatching{JSONObject(raw)}.getOrNull()
                    if(q!=null){
                        box.addView(text(if(pending)"AWAITING YOUR ANSWER" else "QUESTION",11f,accent,true));space(box,6)
                        box.addView(text("",15f,fg,true).apply{richMarkdown.render(this,q.optString("question",raw))})
                        val opts=q.optJSONArray("options")
                        if(opts!=null)for(j in 0 until opts.length()){
                            val option=opts.optString(j);space(box,7)
                            if(pending)box.addView(button(option){answer(p!!,m.optLong("ts"),"question",option)})
                            else box.addView(text(option,13f,muted))
                        }
                        if(pending){space(box,5);box.addView(text("Or type a custom answer below.",12f,muted))}
                        messages.addView(box);space(messages);continue
                    }
                }
                if(pending&&p?.optString("pendingKind")=="approval"){
                    box.addView(text("APPROVAL REQUIRED",11f,accent,true));space(box,5)
                    box.addView(text(raw,13f,fg).apply{setTextIsSelectable(true)})
                    val controls=row()
                    controls.addView(button("Approve",true){confirmAnswer(p!!,m.optLong("ts"),"approve")},LinearLayout.LayoutParams(0,-2,1f))
                    controls.addView(button("Reject"){answer(p!!,m.optLong("ts"),"approval","reject")},LinearLayout.LayoutParams(0,-2,1f))
                    box.addView(controls);messages.addView(box);space(messages);continue
                }
                if(kind=="api_req_started"){
                    val usage=runCatching{JSONObject(raw)}.getOrNull()
                    if(usage!=null){
                        box.addView(text("API · "+usage.optLong("tokensIn")+" in / "+usage.optLong("tokensOut")+" out",11f,muted))
                        messages.addView(box);space(messages,4);continue
                    }
                }
                val heading=row();heading.addView(head,LinearLayout.LayoutParams(0,-2,1f))
                if(!isUser&&isText&&kind!="error"&&Settings.prefs(this).getBoolean("tts-enabled",false))heading.addView(button("Listen"){readAloud(raw)})
                box.addView(heading);space(box,5)
                val message=text(raw,14f,fg).apply{setTextIsSelectable(true)}
                if(isText)richMarkdown.render(message,raw)
                if(!isUser&&isText&&Settings.prefs(this).getBoolean("tts-enabled",false))attachSpeechSelection(message,message.text.toString())
                if(!isText){
                    message.visibility=if(id in collapsed)View.VISIBLE else View.GONE
                    head.text=statusName(kind)+(if(id in collapsed)"  ▴" else "  ▾")
                    head.setOnClickListener{if(id in collapsed){collapsed.remove(id);message.visibility=View.GONE;head.text=statusName(kind)+"  ▾"}else{collapsed.add(id);message.visibility=View.VISIBLE;head.text=statusName(kind)+"  ▴"}}
                }
                box.addView(message);messages.addView(box);space(messages)
            }
            if(nearBottom&&historyOffset<=80)scroll.post{scroll.fullScroll(View.FOCUS_DOWN)}
        }
        val completion=if(live)p?.optString("completionId").orEmpty() else ""
        val completionKey=projectId+"/"+completion
        if(resumed&&completion.isNotBlank()&&completionKey!=lastAcknowledged){lastAcknowledged=completionKey;Live.ack(applicationContext,projectId,completion)}
    }
    private fun referenceChat(){
        val current=project()?:return
        val bot=isBot(current)
        val connection=current.optString("connectionId")
        val raw=current.optString("id").substringAfter('/',"")
        val other=projects().firstOrNull{p->
            p.optString("connectionId")==connection&&isBot(p)!=bot&&
            (if(bot)p.optString("id").substringAfter('/',"")==current.optString("parentProjectId")
            else p.optString("parentProjectId")==raw&&p.optString("state")!="disconnected")
        }
        if(other==null){toast("Linked conversation history unavailable");return}
        val choices=chatItems(other)
        if(choices.isEmpty()){toast("No conversations to reference");return}
        AlertDialog.Builder(this).setTitle(if(bot)"Select AI conversation" else "Select OpenBot conversation")
            .setItems(choices.map{it.optString("title").ifBlank{"Untitled chat"}}.toTypedArray()){_,i->
                val id=choices[i].optString("id")
                if(id.isNotBlank()){
                    val token="[["+(if(bot)"ai" else "bot")+":"+id+"]]"
                    val old=composer.text.toString()
                    composer.setText((old.trimEnd()+"\n"+token).trimStart());composer.setSelection(composer.text.length)
                    toast("Reference attached. Recent excerpts are included only when you send.")
                }
            }.show()
    }
    private fun modeDescriptor(p:JSONObject?):JSONObject?{
        val controls=p?.optJSONArray("capabilities")?:return null
        return (0 until controls.length()).mapNotNull{controls.optJSONObject(it)}.firstOrNull{it.optString("id")=="mode"&&it.optString("type")=="select"}
    }
    private fun renderModeBar(p:JSONObject?){
        val descriptor=modeDescriptor(p)
        val opts=descriptor?.optJSONArray("options")?:JSONArray()
        val supported=(0 until opts.length()).mapNotNull{opts.optJSONObject(it)?.optString("value")}.toSet()
        val current=descriptor?.optString("value")
        val online=p!=null&&Live.error.isBlank()&&p.optString("state")!="disconnected"
        val key=projectId+":"+current+":"+supported.sorted().joinToString(",")+":"+online
        if(key==modeKey)return
        modeKey=key;modeBar.removeAllViews()
        for((i,value) in listOf("plan","act","crucible").withIndex()){
            if(i>0)modeBar.addView(View(this),LinearLayout.LayoutParams(dp(6),1))
            val available=online&&value in supported
            val item=button(value.replaceFirstChar{it.uppercase()},available&&current==value){
                val fresh=project()
                val d=modeDescriptor(fresh)
                val choices=d?.optJSONArray("options")?:JSONArray()
                if(fresh==null||Live.error.isNotBlank()||fresh.optString("state")=="disconnected"||
                    (0 until choices.length()).none{choices.optJSONObject(it)?.optString("value")==value}){
                    toast("Mode unavailable on this workstation")
                }else if(d?.optString("value")!=value)control(fresh,"mode",value)
            }
            item.isEnabled=available
            item.alpha=if(available)1f else 0.45f
            item.contentDescription=value.replaceFirstChar{it.uppercase()}+if(!available)" unavailable" else if(current==value)" selected" else ""
            modeBar.addView(item,LinearLayout.LayoutParams(0,-2,1f))
        }
    }
    private fun attachSpeechSelection(view:TextView,raw:String){
        view.customSelectionActionModeCallback=object:android.view.ActionMode.Callback{
            override fun onCreateActionMode(mode:android.view.ActionMode,menu:android.view.Menu):Boolean{
                menu.add(0,701,0,"Read selection")
                menu.add(0,702,1,"Read from here")
                return true
            }
            override fun onPrepareActionMode(mode:android.view.ActionMode,menu:android.view.Menu)=false
            override fun onActionItemClicked(mode:android.view.ActionMode,item:android.view.MenuItem):Boolean{
                if(item.itemId!=701&&item.itemId!=702)return false
                val a=minOf(view.selectionStart,view.selectionEnd).coerceIn(0,raw.length)
                val b=maxOf(view.selectionStart,view.selectionEnd).coerceIn(a,raw.length)
                if(a==b)return false
                val chosen=if(item.itemId==701)raw.substring(a,b) else raw.substring(a)
                mode.finish();readAloud(chosen)
                return true
            }
            override fun onDestroyActionMode(mode:android.view.ActionMode){}
        }
    }
    private fun readAloud(raw:String){
        speechDialog?.dismiss();speech.stop()
        val parts=speech.sections(raw)
        if(parts.isEmpty()){toast("No readable text");return}
        val pane=col();pad(pane,14)
        val progress=text("",13f,muted,true);pane.addView(progress)
        val seek=SeekBar(this).apply{max=(parts.size-1).coerceAtLeast(0);isEnabled=parts.size>1}
        pane.addView(seek)
        val preview=text("",15f,fg).apply{setTextIsSelectable(true)}
        pane.addView(ScrollView(this).apply{addView(preview)},LinearLayout.LayoutParams(-1,dp(160)))
        val controls=row()
        var current=0;var playing=false;var resumeAfterDrag=false
        lateinit var playButton:TextView
        fun refresh(index:Int,active:Boolean){
            current=index;playing=active;seek.progress=index
            progress.text="Section "+(index+1)+" / "+parts.size
            preview.text=parts[index];playButton.text=if(active)"Pause" else "Play"
        }
        fun play(index:Int){
            speech.play(parts,index,{n,active->refresh(n,active)},{message->refresh(current,false);toast(message)})
        }
        fun jump(index:Int){
            val next=index.coerceIn(parts.indices)
            val active=playing
            speech.stop();refresh(next,false)
            if(active)play(next)
        }
        controls.addView(button("Previous"){jump(current-1)},LinearLayout.LayoutParams(0,-2,1f))
        playButton=button("Play",true){if(playing){speech.stop();refresh(current,false)}else play(current)}
        controls.addView(playButton,LinearLayout.LayoutParams(0,-2,1f))
        controls.addView(button("Next"){jump(current+1)},LinearLayout.LayoutParams(0,-2,1f))
        pane.addView(controls)
        seek.setOnSeekBarChangeListener(object:SeekBar.OnSeekBarChangeListener{
            override fun onStartTrackingTouch(bar:SeekBar){resumeAfterDrag=playing;speech.stop();playing=false;playButton.text="Play"}
            override fun onProgressChanged(bar:SeekBar,value:Int,fromUser:Boolean){
                if(fromUser){current=value;progress.text="Section "+(value+1)+" / "+parts.size;preview.text=parts[value]}
            }
            override fun onStopTrackingTouch(bar:SeekBar){refresh(bar.progress,false);if(resumeAfterDrag)play(current)}
        })
        val dialog=AlertDialog.Builder(this).setTitle("Read aloud").setView(pane)
            .setPositiveButton("Stop",null).create()
        dialog.setOnDismissListener{if(speechDialog===dialog){speech.stop();speechDialog=null}}
        speechDialog=dialog;dialog.show();refresh(0,false);play(0)
    }
    private fun send(requested:String){
        val p=project() ?: run{toast("Project offline");return}
        if(Live.error.isNotBlank()||p.optString("state")=="disconnected"){toast("Workstation disconnected");return}
        if(pendingNew){toast("New chat request pending");return}
        val live=!draft&&chatId==active(p)&&chatId.isNotBlank()
        val action=when(requested){"send"->if(draft)"new" else if(live&&p.optString("pendingKind")=="question")"answer" else if(live)"queue" else "resume";else->requested}
        if(action in listOf("stop","shove")&&!live){toast("Select the live chat first");return}
        val prompt=composer.text.toString().trim()
        if(action!="stop"&&prompt.isBlank()){toast("Enter a message");return}
        val body=JSONObject().put("id",UUID.randomUUID().toString()).put("projectId",projectId).put("taskId",active(p)).put("action",action)
            .put("prompt",if(action=="stop")"" else prompt).put("targetTaskId",if(action=="resume")chatId else "")
        if(action=="answer")body.put("interactionTs",p.optLong("pendingTs")).put("interactionKind","question")
        val pid=projectId;val cid=chatId;val epoch=historyEpoch
        val submit={
            if(action=="new"){pendingNew=true;oldActive=active(p)}
            Live.command(applicationContext,body){result->runOnUiThread{
                toast(result)
                if(historyEpoch==epoch&&projectId==pid&&chatId==cid&&screen=="chat"){
                    if(result=="Command submitted"){if(action!="stop"&&composer.text.toString().trim()==prompt)composer.setText("")}
                    else if(action=="new")pendingNew=false
                }
            }}
        }
        if(action in listOf("stop","shove","resume"))AlertDialog.Builder(this).setTitle(statusName(action))
            .setMessage(if(action=="resume")"Resume this saved chat on the idle desktop?" else "Apply to this exact active chat?")
            .setNegativeButton("Cancel",null).setPositiveButton("Confirm"){_,_->submit()}.show()
        else submit()
    }
    private fun answer(p:JSONObject,ts:Long,kind:String,value:String){
        if(projectId!=p.optString("id")||chatId!=p.optString("taskId")){toast("Chat changed");return}
        val b=JSONObject().put("id",UUID.randomUUID().toString()).put("projectId",projectId).put("taskId",chatId)
            .put("action","answer").put("interactionTs",ts).put("interactionKind",kind).put("prompt",value)
        Live.command(applicationContext,b){result->runOnUiThread{toast(result)}}
    }
    private fun confirmAnswer(p:JSONObject,ts:Long,value:String){
        AlertDialog.Builder(this).setTitle("Approve this tool operation?").setMessage("The operation will execute on the selected workstation.")
            .setNegativeButton("Cancel",null).setPositiveButton("Approve"){_,_->answer(p,ts,"approval",value)}.show()
    }
    private fun control(p:JSONObject,id:String,value:Any){
        val b=JSONObject().put("id",UUID.randomUUID().toString()).put("projectId",p.optString("id")).put("taskId",p.optString("taskId"))
            .put("action","control").put("controlId",id).put("value",value)
        Live.command(applicationContext,b){result->runOnUiThread{toast(result)}}
    }
    private fun desktopControls(){
        val p=project() ?: run{toast("Select a project");return}
        val descriptors=p.optJSONArray("capabilities") ?: JSONArray()
        val pane=col();pad(pane,14)
        if(descriptors.length()==0)pane.addView(text("No capabilities reported yet. Update the desktop extension and relay.",14f,muted))
        var group=""
        val items=(0 until descriptors.length()).map{descriptors.getJSONObject(it)}.sortedBy{it.optString("group")}
        for(c in items){
            if(c.optString("group")!=group){group=c.optString("group");space(pane,12);pane.addView(text(group.uppercase(),11f,muted,true));space(pane,6)}
            val id=c.optString("id");val label=c.optString("label")
            when(c.optString("type")){
                "toggle"->{
                    val toggle=Switch(this).apply{text=label;isChecked=c.optBoolean("value");setTextColor(fg)}
                    toggle.setOnCheckedChangeListener{_,v->control(p,id,v)}
                    pane.addView(toggle)
                }
                "select"->{
                    val opts=c.optJSONArray("options") ?: JSONArray()
                    val values=(0 until opts.length()).map{opts.getJSONObject(it)}
                    val current=values.firstOrNull{it.optString("value")==c.optString("value")}?.optString("label") ?: c.optString("value")
                    pane.addView(button("$label · $current"){
                        AlertDialog.Builder(this).setTitle(label).setItems(values.map{it.optString("label")}.toTypedArray()){_,i->control(p,id,values[i].optString("value"))}.show()
                    })
                }
                "action"->pane.addView(button(label){AlertDialog.Builder(this).setTitle(label).setMessage(c.optString("note","Run on desktop?")).setNegativeButton("Cancel",null).setPositiveButton("Run"){_,_->control(p,id,true)}.show()})
            }
            if(c.optString("note").isNotBlank())pane.addView(text(c.optString("note"),11f,muted))
            space(pane,5)
        }
        AlertDialog.Builder(this).setTitle("Desktop controls").setView(ScrollView(this).apply{addView(pane)}).setPositiveButton("Close",null).show()
    }
    private fun refreshConnections(){
        Live.restore(this)
        if(runCatching{Settings.entries(this).any{it.enabled}}.getOrDefault(false))startMonitor()
        else stopService(Intent(this,MonitorService::class.java))
        if(projectId.isNotBlank()&&project()==null)showProjects()
        else {listKey="";transcriptKey="";render()}
    }
    private fun connections(){
        val pane=col();pad(pane,14)
        val entries=runCatching{Settings.entries(this)}.getOrElse{
            toast(it.message?:"Could not load saved connections");return
        }
        val d=AlertDialog.Builder(this).setTitle("Connections & relays")
            .setView(ScrollView(this).apply{addView(pane)}).setPositiveButton("Close",null).create()
        pane.addView(button("+ Add connection",true){d.dismiss();pair()});space(pane,12)
        if(entries.isEmpty())pane.addView(text("No saved connections. Add a PC pairing code for a relay or direct gateway.",14f,muted))
        for(e in entries){
            val box=col().apply{background=shape(surface,8);pad(this,12)}
            val header=row()
            header.addView(text(e.name,16f,fg,true),LinearLayout.LayoutParams(0,-2,1f))
            header.addView(Switch(this).apply{
                isChecked=e.enabled
                contentDescription="Enable "+e.name
                setOnCheckedChangeListener{_,v->
                    runCatching{Settings.enable(this@MainActivity,e.id,v);refreshConnections()}.onSuccess{d.dismiss();connections()}
                        .onFailure{toast(it.message?:"Unable to change connection")}
                }
            })
            box.addView(header)
            box.addView(text(e.kind+" · "+e.pairing.address,12f,muted))
            box.addView(text(if(e.enabled)Live.status(e.id)else "Disabled",13f,accent,true))
            val registrations=projects().filter{it.optString("connectionId")==e.id}
            val machines=registrations.filter{it.optString("state")!="disconnected"}
                .groupBy{it.optString("workstationId").ifBlank{it.optString("workstation")}}
            for((id,windows) in machines.toSortedMap()){
                space(box,7)
                val assistants=windows.count{isBot(it)}
                box.addView(text(windows.first().optString("workstation")+" · "+id.take(8),13f,fg,true))
                box.addView(text("${windows.size-assistants} active project windows · $assistants OpenBot",12f,muted))
            }
            val offline=registrations.count{it.optString("state")=="disconnected"}
            if(offline>0)box.addView(text("$offline disconnected registrations hidden",12f,muted))
            space(box,8)
            val actions=row()
            actions.addView(button("Rename"){
                val field=EditText(this).apply{setText(e.name);setSingleLine()}
                AlertDialog.Builder(this).setTitle("Connection name").setView(field).setNegativeButton("Cancel",null)
                    .setPositiveButton("Save"){_,_->
                        runCatching{Settings.rename(this,e.id,field.text.toString());refreshConnections()}.onSuccess{d.dismiss();connections()}
                            .onFailure{toast(it.message?:"Rename failed")}
                    }.show()
            },LinearLayout.LayoutParams(0,-2,1f))
            actions.addView(button("Re-pair"){d.dismiss();pair(e)},LinearLayout.LayoutParams(0,-2,1f))
            actions.addView(button("Remove"){
                AlertDialog.Builder(this).setTitle("Remove "+e.name+"?")
                    .setMessage("Only this saved connection and its local project cache will be removed. Desktop chats are not deleted.")
                    .setNegativeButton("Cancel",null).setPositiveButton("Remove"){_,_->
                        runCatching{Settings.remove(this,e.id);refreshConnections()}.onSuccess{d.dismiss();connections()}
                            .onFailure{toast(it.message?:"Remove failed")}
                    }.show()
            },LinearLayout.LayoutParams(0,-2,1f))
            box.addView(actions);pane.addView(box);space(pane,10)
        }
        pane.addView(button("Refresh status"){d.dismiss();connections()})
        d.show()
    }
    private fun projectPicker(){
        val machines=projects().filter{!isBot(it)&&it.optString("state")!="disconnected"}
            .sortedWith(compareByDescending<JSONObject>{it.optJSONArray("catalog")?.length() ?: 0}.thenBy{it.optString("id")})
            .distinctBy{it.optString("connectionId")+"/"+it.optString("workstationId").ifBlank{it.optString("workstation")}}
            .sortedBy{it.optString("connectionName")+"/"+it.optString("workstation")}
        if(machines.isEmpty()){toast("No connected workstation");return}
        AlertDialog.Builder(this).setTitle("Choose workstation").setItems(machines.map{it.optString("connectionName")+" · "+it.optString("workstation")+" · "+it.optString("workstationId").take(8)}.toTypedArray()){_,i->
            val p=machines[i];val catalog=p.optJSONArray("catalog") ?: JSONArray()
            val entries=(0 until catalog.length()).map{catalog.getJSONObject(it)}
            val names=entries.map{it.optString("name")+" · "+it.optString("path")}+listOf("Open another folder…","Create a new project folder…")
            AlertDialog.Builder(this).setTitle("Projects on "+p.optString("workstation")).setItems(names.toTypedArray()){_,j->
                if(j<entries.size)projectCommand(p,"open_project",entries[j].optString("id"),"")
                else{
                    val field=EditText(this).apply{hint="Absolute path on workstation";setSingleLine()}
                    AlertDialog.Builder(this).setTitle(if(j==entries.size)"Open folder" else "Create project").setMessage("New paths must be under locally approved project roots. Existing tasks stay in their own windows.").setView(field).setNegativeButton("Cancel",null).setPositiveButton("Confirm"){_,_->projectCommand(p,if(j==entries.size)"open_project" else "create_project","",field.text.toString().trim())}.show()
                }
            }.show()
        }.show()
    }
    private fun projectCommand(p:JSONObject,action:String,id:String,path:String){
        val b=JSONObject().put("id",UUID.randomUUID().toString()).put("projectId",p.optString("id")).put("taskId",p.optString("taskId"))
            .put("action",action).put("targetTaskId",id).put("prompt",path)
        Live.command(applicationContext,b){result->runOnUiThread{toast(result)}}
    }
    private fun dictate(){
        if(!Settings.prefs(this).getBoolean("stt-enabled",false)){voiceSettings();return}
        if(checkSelfPermission(Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED){requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO),24);return}
        if(voice.recording){voice.stop();return}
        val model=Settings.prefs(this).getString("stt-model","en") ?: "en"
        if(!voice.installed(model)){voiceSettings();return}
        val epoch=historyEpoch;val original=composer.text.toString()
        dictationEpoch++
        val attempt=dictationEpoch
        speech.stop()
        mic.text="Stop mic"
        voice.start(model,{result->runOnUiThread{
            if(screen=="chat"&&historyEpoch==epoch&&attempt==dictationEpoch){
                composer.setText(listOf(original,result).filter{it.isNotBlank()}.joinToString(" "));composer.setSelection(composer.text.length)
            }
        }},{status->runOnUiThread{if(screen=="chat"&&attempt==dictationEpoch)mic.text="Dictate";toast(status)}})
    }
    private fun voiceSettings(){
        val pane=col();pad(pane,14)
        val prefs=Settings.prefs(this)
        val stt=Switch(this).apply{text="Offline dictation";isChecked=prefs.getBoolean("stt-enabled",false);setOnCheckedChangeListener{_,v->prefs.edit().putBoolean("stt-enabled",v).apply();if(!v)voice.cancel()}}
        val tts=Switch(this).apply{text="Read responses aloud";isChecked=prefs.getBoolean("tts-enabled",false);setOnCheckedChangeListener{_,v->prefs.edit().putBoolean("tts-enabled",v).apply();if(!v)speech.stop();transcriptKey=""}}
        pane.addView(stt);pane.addView(tts);space(pane,8)
        val status=text("",12f,muted);pane.addView(status)
        for(model in OfflineVoice.models){
            space(pane,6)
            pane.addView(button(model.label+if(voice.installed(model.id))" · Installed" else " · Download"){
                prefs.edit().putString("stt-model",model.id).putBoolean("stt-enabled",true).apply()
                if(voice.installed(model.id)){status.text="Selected "+model.label;stt.isChecked=true}
                else voice.download(model.id){msg->runOnUiThread{status.text=msg;if(voice.installed(model.id))stt.isChecked=true}}
            })
        }
        space(pane,8)
        val voiceLabel=button("Choose offline voice"){
            val choices=speech.voices()
            if(choices.isEmpty()){toast("Install an offline voice in Android settings")}
            else AlertDialog.Builder(this).setTitle("Offline voice").setItems(choices.map{it.locale.displayName+" · "+it.name+" · quality "+it.quality}.toTypedArray()){_,i->
                prefs.edit().putString("tts-voice",choices[i].name).apply()
                speech.speak("This is your selected RimeForge voice."){toast(it)}
            }.show()
        }
        pane.addView(voiceLabel)
        pane.addView(text("Speaking speed",13f,muted))
        pane.addView(SeekBar(this).apply{
            max=60;progress=((prefs.getFloat("tts-rate",0.95f)-0.7f)*100).toInt().coerceIn(0,60)
            setOnSeekBarChangeListener(object:SeekBar.OnSeekBarChangeListener{
                override fun onStartTrackingTouch(bar:SeekBar){}
                override fun onProgressChanged(bar:SeekBar,value:Int,fromUser:Boolean){if(fromUser)prefs.edit().putFloat("tts-rate",0.7f+value/100f).apply()}
                override fun onStopTrackingTouch(bar:SeekBar){}
            })
        })
        pane.addView(button("Test local voice"){speech.speak("RimeForge voice playback is ready."){toast(it)}})
        pane.addView(button("Stop speech"){speech.stop()})
        pane.addView(button("Android voice settings"){runCatching{startActivity(Intent(android.speech.tts.TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA))}.onFailure{toast("Open your device text-to-speech settings")}})
        AlertDialog.Builder(this).setTitle("Voice & speech").setView(ScrollView(this).apply{addView(pane)}).setPositiveButton("Close",null).show()
    }
    private fun navigateBack(){voice.cancel();speech.stop();when(screen){"chat"->showChats();"chats"->showProjects();else->finish()}}
    @Deprecated("Back navigation") override fun onBackPressed(){navigateBack()}
    private fun settings(){
        val pane=col();pad(pane,14)
        pane.addView(button("Voice & speech"){voiceSettings()});space(pane)
        if(project()!=null&&!isBot(project())){pane.addView(button("Desktop controls"){desktopControls()});space(pane)}
        pane.addView(text(Updates.status,13f,muted));space(pane)
        pane.addView(button("Check for updates"){Updates.schedule(this,true);toast("Checking…")})
        space(pane);pane.addView(button("Install verified update"){runCatching{Updates.install(this)}.onFailure{toast(it.message ?: "No update")}})
        space(pane)
        val auto=Switch(this).apply{text="Automatic updates";isChecked=Settings.prefs(this@MainActivity).getBoolean("auto-update",true);setOnCheckedChangeListener{_,v->Settings.prefs(this@MainActivity).edit().putBoolean("auto-update",v).apply();if(v)Updates.schedule(this@MainActivity)}}
        pane.addView(auto)
        val d=AlertDialog.Builder(this).setTitle("Settings").setView(pane).setNegativeButton("Close",null).create()
        space(pane);pane.addView(button("Connections & relays"){d.dismiss();connections()});d.show()
    }
    private fun pair(existing:ConnectionEntry?=null){
        val pane=col();pad(pane,12)
        val name=EditText(this).apply{hint="Connection name (optional)";setSingleLine();setText(existing?.name.orEmpty())}
        val kind=Spinner(this).apply{
            adapter=ArrayAdapter(this@MainActivity,android.R.layout.simple_spinner_dropdown_item,listOf("Relay","Direct"))
            setSelection(if(existing?.kind=="Direct")1 else 0)
            isEnabled=existing==null
        }
        if(existing==null){pane.addView(name);pane.addView(kind);space(pane,8)}
        val code=EditText(this).apply{
            hint="Paste PC pairing code"
            isSingleLine=true
            inputType=InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
            importantForAutofill=View.IMPORTANT_FOR_AUTOFILL_NO
        }
        pane.addView(code,LinearLayout.LayoutParams(-1,-2))
        val d=AlertDialog.Builder(this).setTitle(if(existing==null)"Add connection" else "Re-pair "+existing.name)
            .setMessage("On your PC, open RimeForge → Settings → Remote Access and copy this PC’s pairing code. Paste it below.")
            .setView(pane).setNegativeButton("Cancel",null).setPositiveButton("Connect",null).create()
        d.setOnShowListener{
            val connect=d.getButton(AlertDialog.BUTTON_POSITIVE)
            connect.isEnabled=false
            code.addTextChangedListener(object:TextWatcher{
                override fun beforeTextChanged(s:CharSequence?,start:Int,count:Int,after:Int){}
                override fun onTextChanged(s:CharSequence?,start:Int,before:Int,count:Int){connect.isEnabled=!s.isNullOrBlank()}
                override fun afterTextChanged(s:Editable?){}
            })
            connect.setOnClickListener{
                runCatching{
                    val p=parsePairingCode(code.text.toString())
                    if(existing==null)Settings.add(this,p,name.text.toString(),kind.selectedItem.toString())
                    else Settings.replace(this,existing.id,p)
                    refreshConnections();d.dismiss();connections()
                }.onFailure{code.error=it.message ?: "Invalid pairing code"}
            }
        }
        d.show()
    }
    private fun render(){
        when(screen){"projects"->renderProjects();"chats"->renderChats();"chat"->renderChat()}
        if(resumed&&Settings.prefs(this).getBoolean("auto-update",true)&&Updates.status.contains("downloaded")&&Updates.status!=lastOfferedUpdate){
            lastOfferedUpdate=Updates.status
            AlertDialog.Builder(this).setTitle("Update ready").setMessage(Updates.status).setNegativeButton("Later",null)
                .setPositiveButton("Install"){_,_->runCatching{Updates.install(this)}.onFailure{toast(it.message ?: "Install failed")}}.show()
        }
    }
    private val tick=object:Runnable{override fun run(){if(resumed){render();handler.postDelayed(this,1000)}}}
    override fun onSaveInstanceState(out:Bundle){
        out.putString("screen",screen);out.putBoolean("botMode",botMode)
        out.putString("projectId",projectId);out.putString("chatId",chatId)
        out.putBoolean("draft",draft);out.putBoolean("pendingNew",pendingNew);out.putString("oldActive",oldActive)
        if(screen=="chat"&&::composer.isInitialized)out.putString("composer",composer.text.toString().take(32000))
        super.onSaveInstanceState(out)
    }
    override fun onResume(){super.onResume();resumed=true;Live.visible=screen=="chat";handler.removeCallbacks(tick);handler.post(tick)}
    override fun onPause(){voice.cancel();speechDialog?.dismiss();speech.stop();resumed=false;Live.visible=false;handler.removeCallbacks(tick);super.onPause()}
    override fun onDestroy(){voice.close();speech.close();super.onDestroy()}
    override fun onNewIntent(intent:Intent){super.onNewIntent(intent);setIntent(intent);intent.getStringExtra("project")?.takeIf{it.isNotBlank()}?.let{projectId=it;showChats()}}
}
