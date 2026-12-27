//go:build windows

package main

import (
	"fmt"
	"net"
	"os"
	"path/filepath"
	"runtime"
 "sort"
	"strconv"
	"strings"
	"syscall"
	"unsafe"
)

var (
	user32       = syscall.NewLazyDLL("user32.dll")
	kernel32     = syscall.NewLazyDLL("kernel32.dll")
	gdi32        = syscall.NewLazyDLL("gdi32.dll")
	createWindow = user32.NewProc("CreateWindowExW")
	defWindow    = user32.NewProc("DefWindowProcW")
	setText      = user32.NewProc("SetWindowTextW")
	getText      = user32.NewProc("GetWindowTextW")
	getTextLen   = user32.NewProc("GetWindowTextLengthW")
	sendMessage  = user32.NewProc("SendMessageW")
	messageBox   = user32.NewProc("MessageBoxW")
)

type winClass struct {
	size, style                        uint32
	proc                               uintptr
	clsExtra, winExtra                 int32
	instance, icon, cursor, background uintptr
	menu, className                    *uint16
	iconSmall                          uintptr
}
type winMsg struct {
	hwnd           uintptr
	message        uint32
	wParam, lParam uintptr
	time           uint32
	x, y           int32
	private        uint32
}

func wide(s string) *uint16 {
	p, _ := syscall.UTF16PtrFromString(strings.ReplaceAll(s, "\x00", ""))
	return p
}
func ptr(s string) uintptr { return uintptr(unsafe.Pointer(wide(s))) }
func textOf(h uintptr) string {
	n, _, _ := getTextLen.Call(h)
	if n > 1<<20 {
		n = 1 << 20
	}
	buf := make([]uint16, n+1)
	getText.Call(h, uintptr(unsafe.Pointer(&buf[0])), n+1)
	return syscall.UTF16ToString(buf)
}
func set(h uintptr, s string)  { setText.Call(h, ptr(s)) }
func info(h uintptr, s string) { messageBox.Call(h, ptr(s), ptr("RimeForge Relay"), 0x40) }
func failure(h uintptr, e error) {
	if e != nil {
		messageBox.Call(h, ptr(e.Error()), ptr("RimeForge Relay"), 0x10)
	}
}

type relayGUI struct {
	hwnd, instance, font                                                                    uintptr
	dir                                                                                     string
	updater                                                                                 *gatewayUpdater
	reg                                                                                     *registry
	rt                                                                                      *relayRuntime
	config                                                                                  gatewayConfig
	listen, advertise, mode, port, report, account, ip, creds, status, approval, autoUpdate uintptr
	target, upstreamKey, name, clearKey, selectedInfo uintptr
 accountIDs []string
 accountSignature, selected string
	last                                                                                    string
	invite string
}

var activeGUI *relayGUI

const (
	startID    = 100
	stopID     = 101
	approveID  = 102
	disableID  = 103
	createID   = 104
	blockID    = 105
	unblockID  = 106
	approvalID = 107
	saveID     = 108
	updateID   = 109
	hostGUIID = 110
	copyInviteID = 111
 createForwardID = 112
 accountSelectID = 113
 newAccountID = 114
 saveAccountID = 115
 deleteAccountID = 116
 rotateAccountID = 117
 testModelID = 118
 hideCredentialsID = 119
)

func (g *relayGUI) child(class, label string, style uintptr, x, y, w, h int, id int) uintptr {
	handle, _, _ := createWindow.Call(0, ptr(class), ptr(label), 0x50000000|style, uintptr(x), uintptr(y), uintptr(w), uintptr(h), g.hwnd, uintptr(id), g.instance, 0)
	sendMessage.Call(handle, 0x30, g.font, 1)
	return handle
}
func (g *relayGUI) label(s string, x, y, w int) { g.child("STATIC", s, 0, x, y, w, 20, 0) }
func (g *relayGUI) input(s string, x, y, w int) uintptr {
	return g.child("EDIT", s, 0x00800000|0x00010000|0x80, x, y, w, 25, 0)
}
func (g *relayGUI) button(s string, x, y, w, id int) uintptr {
	return g.child("BUTTON", s, 0x00010000, x, y, w, 30, id)
}
func (g *relayGUI) build() {
	g.label("RELAY CONFIGURATION", 18, 15, 285)
	g.label("Listen address", 18, 44, 130)
	g.listen = g.input(g.config.Listen, 18, 65, 306)
	g.label("Advertised public endpoint", 18, 98, 250)
	g.advertise = g.input(g.config.Advertised, 18, 119, 306)
	g.label("Mode (relay / lan / overlay)", 18, 152, 285)
	g.mode = g.input(g.config.Mode, 18, 173, 306)
	g.label("Fixed local extension port (0 = disabled)", 18, 206, 306)
	g.port = g.input(strconv.Itoa(g.config.LocalExtensionPort), 18, 227, 306)
	g.autoUpdate = g.child("BUTTON", "Automatically stage updates", 3|0x00010000, 18, 260, 306, 24, 0)
	if g.config.AutoUpdate {
		sendMessage.Call(g.autoUpdate, 0xF1, 1, 0)
	}
	g.button("Start", 18, 294, 95, startID)
	g.button("Stop", 121, 294, 95, stopID)
	g.button("Save", 224, 294, 100, saveID)
	g.status = g.child("STATIC", "Stopped", 0, 18, 333, 306, 42, 0)
 g.label("ACCOUNT MANAGEMENT",18,380,306)
 g.label("Select account",18,406,306)
 g.account=g.child("COMBOBOX","",0x00010000|0x00200000|3,18,427,306,250,accountSelectID)
 g.button("New",18,460,95,newAccountID)
 g.button("Enable",121,460,95,approveID)
 g.button("Disable",224,460,100,disableID)
 g.button("Delete selected account",18,495,306,deleteAccountID)
 g.approval=g.child("BUTTON","Require approval for new workstations",3|0x00010000,18,530,310,25,approvalID)
 if g.reg.snapshot().RequireApproval {sendMessage.Call(g.approval,0xF1,1,0)}
 g.label("IP address or CIDR",18,558,306)
 g.ip=g.input("",18,580,306)
 g.button("Blacklist",18,610,148,blockID)
 g.button("Remove block",176,610,148,unblockID)
 g.button("Check updates",18,648,148,updateID)
 g.button("Model host…",176,648,148,hostGUIID)
 g.label("LIVE MONITOR  •  Accounts / workstations / inference sessions",347,15,695)
 g.report=g.child("EDIT","",0x00800000|0x00200000|0x1000|4|0x40,347,40,690,246,0)
 g.label("ACCOUNT EDITOR",347,297,690)
 g.selectedInfo=g.child("STATIC","New account",0,347,319,690,20,0)
 g.label("Account name",347,344,690)
 g.name=g.input("",347,365,690)
 g.label("Model API base URL (reachable from relay; forwarding accounts only)",347,397,690)
 g.target=g.input("",347,419,690)
 g.label("Model API key (blank keeps existing key when editing)",347,450,690)
 g.upstreamKey=g.child("EDIT","",0x00800000|0x00010000|0x80|0x20,347,472,480,25,0)
 g.clearKey=g.child("BUTTON","Remove saved model key",3|0x00010000,836,472,201,25,0)
 g.button("Create API",347,505,128,createForwardID)
 g.button("New tunnel",482,505,128,createID)
 g.button("Save edits",617,505,128,saveAccountID)
 g.button("Rotate key",752,505,128,rotateAccountID)
 g.button("Test model",887,505,150,testModelID)
 g.label("One-time credentials (keep private)",347,552,365)
 g.button("Copy credentials",720,544,155,copyInviteID)
 g.button("Hide",882,544,155,hideCredentialsID)
 g.creds=g.child("EDIT","",0x00800000|0x00200000|0x1000|4|0x40,347,579,690,95,0)
 g.refreshAccounts()
 g.loadAccount("")

}
func confirm(hwnd uintptr,msg string) bool {
 v,_,_:=messageBox.Call(hwnd,ptr(msg),ptr("RimeForge Relay"),0x4|0x30|0x100)
 return v==6
}
func (g *relayGUI) refreshAccounts(){
 accounts:=g.reg.snapshot().Accounts
 ids:=make([]string,0,len(accounts))
 for id:=range accounts{ids=append(ids,id)}
 sort.Slice(ids,func(i,j int)bool{a,b:=accounts[ids[i]],accounts[ids[j]];if a.Name==b.Name{return ids[i]<ids[j]};return a.Name<b.Name})
 labels:=[]string{"(New account)"}
 for _,id:=range ids{
  a:=accounts[id];status:="disabled";if a.Enabled{status="enabled"}
  labels=append(labels,fmt.Sprintf("%s | %s | %s | %s",safeLabel(a.Name),a.Kind,status,id))
 }
 sig:=strings.Join(labels,"\n")
 if sig==g.accountSignature{return}
 g.accountSignature=sig
 g.accountIDs=append([]string{""},ids...)
 sendMessage.Call(g.account,0x14B,0,0)
 for _,label:=range labels{sendMessage.Call(g.account,0x143,0,ptr(label))}
 g.selectCombo()
}
func (g *relayGUI) selectCombo(){
 for i,id:=range g.accountIDs{if id==g.selected{sendMessage.Call(g.account,0x14E,uintptr(i),0);return}}
 sendMessage.Call(g.account,0x14E,0,0)
}
func (g *relayGUI) loadAccount(id string){
 g.selected=id
 g.refreshAccounts()
 g.selectCombo()
 a,ok:=g.reg.account(id)
 if !ok{g.selected=""}
 set(g.name,a.Name);set(g.target,a.Target);set(g.upstreamKey,"");set(g.creds,"");g.invite=""
 sendMessage.Call(g.clearKey,0xF1,0,0)
 enabled:=uintptr(0);if !ok||a.Kind=="forward"{enabled=1}
 for _,h:=range []uintptr{g.target,g.upstreamKey}{user32.NewProc("EnableWindow").Call(h,enabled)}
 if !ok || a.Kind!="forward"{enabled=0}
 user32.NewProc("EnableWindow").Call(g.clearKey,enabled)
 g.updateSelectedInfo()
}
func (g *relayGUI) updateSelectedInfo(){
 a,ok:=g.reg.account(g.selected)
 if !ok{set(g.selectedInfo,"New account — enter a name, model URL and optional key");return}
 status:="disabled";if a.Enabled{status="enabled"}
 keyStatus:="";if a.Kind=="forward"{keyStatus=" | no model key saved";if a.ModelAPIKey!=""{keyStatus=" | model key saved"}}
 set(g.selectedInfo,fmt.Sprintf("%s | %s | %s%s",a.Kind,status,a.ID,keyStatus))
}
func (g *relayGUI) removeModelKey()bool{v,_,_:=sendMessage.Call(g.clearKey,0xF0,0,0);return v==1}
func (g *relayGUI) tunnelEndpoint()(string,error){
 if g.rt==nil{return "",fmt.Errorf("start the relay first")}
 addr,err:=net.ResolveTCPAddr("tcp",g.rt.address);if err!=nil{return "",err}
 endpoint:=relayMobileEndpoint(addr,g.config.Advertised,g.config.Mode=="lan"||g.config.Mode=="overlay")
 if endpoint==""{return "",fmt.Errorf("set the advertised public endpoint and restart the relay")}
 return endpoint,nil
}
func (g *relayGUI) settings() error {
	c := g.config
	c.Listen = strings.TrimSpace(textOf(g.listen))
	c.Advertised = strings.TrimSpace(textOf(g.advertise))
	c.Mode = strings.TrimSpace(textOf(g.mode))
	p, e := strconv.Atoi(strings.TrimSpace(textOf(g.port)))
	if e != nil {
		return fmt.Errorf("invalid local extension port")
	}
	c.LocalExtensionPort = p
	update, _, _ := sendMessage.Call(g.autoUpdate, 0xF0, 0, 0)
	c.AutoUpdate = update == 1
	if e = saveGatewayConfig(filepath.Join(g.dir, "gateway-settings.json"), c); e != nil {
		return e
	}
	g.config = c
	return nil
}
func (g *relayGUI) refresh() {
 g.refreshAccounts()
	r := registryReport(g.reg, g.rt)
	if r != g.last {
		g.last = r
		set(g.report, r)
	}
	if g.rt != nil {
		set(g.status, "Listening on "+g.rt.address)
	}
}
func (g *relayGUI) command(id int) {
	var e error
	switch id {
	case startID:
		if g.rt != nil {
			return
		}
		if e = g.settings(); e == nil {
			g.rt, e = managedRelay(g.dir, g.config, g.reg)
		}
		if e == nil && g.config.AutoUpdate {
			go g.updater.stagePeriodically()
		}
	case stopID:
		if g.rt != nil {
			g.rt.stop()
			g.rt = nil
		}
		set(g.status, "Stopped")
	case saveID:
		e = g.settings()
 case accountSelectID:
  index,_,_:=sendMessage.Call(g.account,0x147,0,0)
  if index<uintptr(len(g.accountIDs)){g.loadAccount(g.accountIDs[index])}
 case newAccountID:
  g.loadAccount("")
 case approveID,disableID:
  e=g.reg.setEnabled(g.selected,id==approveID)
  if e==nil{g.updateSelectedInfo()}
 case saveAccountID:
  if g.selected==""{e=fmt.Errorf("select an existing account");break}
  e=g.reg.editAccount(g.selected,textOf(g.name),textOf(g.target),textOf(g.upstreamKey),g.removeModelKey())
  if e==nil{g.loadAccount(g.selected);info(g.hwnd,"Account saved. Existing access key is unchanged.")}
 case deleteAccountID:
  a,ok:=g.reg.account(g.selected)
  if !ok{e=fmt.Errorf("select an existing account");break}
  msg:="Delete "+safeLabel(a.Name)+"? Its credentials will stop working."
  if a.Kind=="workstation"{msg+=" Re-pair the workstation with a new identity to connect again."}
  if !confirm(g.hwnd,msg){break}
  e=g.reg.deleteAccount(a.ID)
  if e==nil{if g.rt!=nil{g.rt.relay.forgetWorkstation(a.ID)};g.loadAccount("")}
 case createID:
  if g.selected!=""{e=fmt.Errorf("click New first to create a separate account");break}
  endpoint,err:=g.tunnelEndpoint();if err!=nil{e=err;break}
  var id,host,client string
  id,host,client,e=g.reg.createTunnel(textOf(g.name))
  if e==nil{g.loadAccount(id);g.invite,e=encodeSetupKey(hostInvitePrefix,hostInvitation{endpoint,g.rt.fingerprint,id,host,client});if e==nil{set(g.creds,g.invite)}}
 case createForwardID:
  if g.selected!=""{e=fmt.Errorf("click New first, or Save edits to update the selected account");break}
  if g.rt==nil{e=fmt.Errorf("start the relay first");break}
  var id,key string
  id,key,e=g.reg.createForward(textOf(g.name),textOf(g.target),textOf(g.upstreamKey),g.rt.fingerprint)
  if e==nil{g.loadAccount(id);set(g.creds,key)}
 case rotateAccountID:
  a,ok:=g.reg.account(g.selected)
  if !ok||a.Kind=="workstation"{e=fmt.Errorf("select a forwarding or tunnel account; workstation keys are managed by VS Code");break}
  if g.rt==nil{e=fmt.Errorf("start the relay first");break}
  endpoint:=""
  if a.Kind=="tunnel"{endpoint,e=g.tunnelEndpoint();if e!=nil{break}}
  if !confirm(g.hwnd,"Rotate credentials? Existing clients will disconnect and need the new credentials."){break}
  var key,host,client string
  key,host,client,e=g.reg.rotateAccount(a.ID,g.rt.fingerprint)
  if e==nil{
   g.loadAccount(a.ID)
   if a.Kind=="tunnel"{g.invite,e=encodeSetupKey(hostInvitePrefix,hostInvitation{endpoint,g.rt.fingerprint,a.ID,host,client});key=g.invite}
   if e==nil{set(g.creds,key)}
  }
 case testModelID:
  target,key:=textOf(g.target),textOf(g.upstreamKey)
  a,ok:=g.reg.account(g.selected)
  if ok&&a.Kind!="forward"{e=fmt.Errorf("select a forwarding account or create a new one");break}
  if key==""&&ok&&!g.removeModelKey(){key=a.ModelAPIKey}
  if g.removeModelKey(){key=""}
  go func(){result,err:=probeForwardModel(target,key);if err!=nil{failure(g.hwnd,err)}else{info(g.hwnd,result)}}()
 case hideCredentialsID:
  set(g.creds,"");g.invite=""
 case copyInviteID:
  if textOf(g.creds)==""{e=fmt.Errorf("create or rotate an access key first")}else{copyEdit(g.creds)}
	case hostGUIID:
		openModelHostGUI(g)
	case approvalID:
		v, _, _ := sendMessage.Call(g.approval, 0xF0, 0, 0)
		e = g.reg.requireApproval(v == 1)
	case blockID:
		e = g.reg.blacklist(textOf(g.ip), true)
	case unblockID:
		e = g.reg.blacklist(textOf(g.ip), false)
	case updateID:
		go func() {
			g.updater.checkBeforeStart()
			info(g.hwnd, "Update check finished. Restart the relay to apply a verified staged update.")
		}()
	}
	if e != nil {
		failure(g.hwnd, e)
	}
	if g.rt != nil {
		g.rt.relay.tunnel.enforce()
        g.rt.relay.forward.enforce()
	}
	g.refresh()
}
func guiProc(hwnd uintptr, msg uint32, wp, lp uintptr) uintptr {
	g := activeGUI
	if g != nil {
		switch msg {
		case 0x111:
			if id := int(wp & 0xffff); id >= startID && id <= hideCredentialsID && (id!=accountSelectID || (wp>>16)&0xffff==1) {
				g.command(id)
			}
			return 0
		case 0x113:
			g.refresh()
			return 0
		case 0x2:
			if activeModelHost != nil { user32.NewProc("DestroyWindow").Call(activeModelHost.hwnd) }
			if g.rt != nil {
				g.rt.stop()
				g.rt = nil
			}
			user32.NewProc("PostQuitMessage").Call(0)
			return 0
		}
	}
	v, _, _ := defWindow.Call(hwnd, uintptr(msg), wp, lp)
	return v
}
func launchPlatformGUI(dir string, updater *gatewayUpdater) bool {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	startSaved := os.Getenv("RIMEFORGE_GATEWAY_START_SAVED") == "1"
	os.Unsetenv("RIMEFORGE_GATEWAY_START_SAVED")
	if !startSaved {
		launched, _ := updater.launchPending(false)
		if launched {
			return true
		}
	}
	reg, e := newRegistry(registryPath(dir))
	if e != nil {
		failure(0, e)
		return true
	}
	c, e := readGatewayConfig(filepath.Join(dir, "gateway-settings.json"))
	if e != nil {
		failure(0, e)
		c = defaultGatewayConfig()
	}
	instance, _, _ := kernel32.NewProc("GetModuleHandleW").Call(0)
	cursor, _, _ := user32.NewProc("LoadCursorW").Call(0, 32512)
	font, _, _ := gdi32.NewProc("GetStockObject").Call(17)
	cls := winClass{size: uint32(unsafe.Sizeof(winClass{})), proc: syscall.NewCallback(guiProc), instance: instance, cursor: cursor, background: 6, className: wide("RimeForgeRelayAdmin")}
	atom, _, _ := user32.NewProc("RegisterClassExW").Call(uintptr(unsafe.Pointer(&cls)))
	if atom == 0 {
		failure(0, fmt.Errorf("Cannot register relay window"))
		return true
	}
	g := &relayGUI{dir: dir, updater: updater, reg: reg, config: c, instance: instance, font: font}
	activeGUI = g
	hwnd, _, _ := createWindow.Call(0, uintptr(unsafe.Pointer(cls.className)), ptr("RimeForge Relay — Administration"), 0x00CA0000, 90, 70, 1075, 745, 0, 0, instance, 0)
	if hwnd == 0 {
		failure(0, fmt.Errorf("Cannot open relay window"))
		return true
	}
	g.hwnd = hwnd
	g.build()
	g.refresh()
	user32.NewProc("ShowWindow").Call(hwnd, 5)
	user32.NewProc("UpdateWindow").Call(hwnd)
	user32.NewProc("SetTimer").Call(hwnd, 1, 1000, 0)
	if startSaved {
		g.command(startID)
	}
	var m winMsg
	for {
		v, _, _ := user32.NewProc("GetMessageW").Call(uintptr(unsafe.Pointer(&m)), 0, 0, 0)
		if int32(v) <= 0 {
			break
		}
		user32.NewProc("TranslateMessage").Call(uintptr(unsafe.Pointer(&m)))
		user32.NewProc("DispatchMessageW").Call(uintptr(unsafe.Pointer(&m)))
	}
	activeGUI = nil
	return true
}
