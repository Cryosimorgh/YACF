//go:build windows

package main

import (
	"fmt"
	"net"
	"strconv"
	"strings"
	"syscall"
	"unsafe"
)

const (
	hostStartID = 201
	hostStopID = 202
	hostCopyID = 203
	hostCheckID = 204
)

type modelHostGUI struct {
	relay *relayGUI
	hwnd, invitation, endpoint, apiKey, slots, statusText, access uintptr
	setup hostSetup
	running *managedInferenceHost
	accessKey string
}

var activeModelHost *modelHostGUI
var modelHostClassRegistered bool

func copyEdit(h uintptr) {
	sendMessage.Call(h,0xB1,0,^uintptr(0)) // EM_SETSEL
	sendMessage.Call(h,0x301,0,0) // WM_COPY
	sendMessage.Call(h,0xB1,0,0)
}

func openModelHostGUI(g *relayGUI) {
	if activeModelHost != nil { user32.NewProc("SetForegroundWindow").Call(activeModelHost.hwnd);return }
	if !modelHostClassRegistered {
		cursor,_,_:=user32.NewProc("LoadCursorW").Call(0,32512)
		cls:=winClass{size:uint32(unsafe.Sizeof(winClass{})),proc:syscall.NewCallback(modelHostProc),instance:g.instance,cursor:cursor,background:6,className:wide("RimeForgeModelHost")}
		atom,_,_:=user32.NewProc("RegisterClassExW").Call(uintptr(unsafe.Pointer(&cls)))
		if atom==0 {failure(g.hwnd,fmt.Errorf("cannot register model host window"));return}
		modelHostClassRegistered=true
	}
	setup,err:=readHostSetup(g.dir)
	if err!=nil {failure(g.hwnd,err);return}
	h:=&modelHostGUI{relay:g,setup:setup}
	hwnd,_,_:=createWindow.Call(0,ptr("RimeForgeModelHost"),ptr("RimeForge — Model host"),0x00CA0000,140,110,680,515,0,0,g.instance,0)
	if hwnd==0 {failure(g.hwnd,fmt.Errorf("cannot open model host window"));return}
	h.hwnd=hwnd
	activeModelHost=h
	h.build()
	user32.NewProc("ShowWindow").Call(hwnd,5)
	user32.NewProc("UpdateWindow").Call(hwnd)
	user32.NewProc("SetTimer").Call(hwnd,1,1000,0)
}
func(h *modelHostGUI) build(){
	g:=&relayGUI{hwnd:h.hwnd,instance:h.relay.instance,font:h.relay.font}
	g.label("MODEL HOST   •   Run this on the PC with the LLM",18,15,620)
	g.label("Host invitation — copy from the relay administration window",18,48,620)
	invite:=""
	if h.setup.Invitation.Account!="" {invite,_=encodeSetupKey(hostInvitePrefix,h.setup.Invitation)}
	if h.relay.invite!="" {invite=h.relay.invite}
	h.invitation=g.input(invite,18,70,625)
	g.label("Local model address (OpenAI compatible)",18,106,620)
	target:=h.setup.Target
	if target=="" {target="http://127.0.0.1:8080/v1"}
	h.endpoint=g.input(target,18,128,625)
	g.label("Model API key (optional)",18,165,460)
	h.apiKey=g.child("EDIT",h.setup.ModelAPIKey,0x00800000|0x00010000|0x80|0x20,18,187,460,25,0)
	g.label("Concurrent requests",495,165,150)
	slots:=h.setup.Slots
	if slots==0 {slots=3}
	h.slots=g.input(strconv.Itoa(slots),495,187,148)
	g.button("Start host",18,226,150,hostStartID)
	g.button("Stop host",178,226,150,hostStopID)
	g.button("Test local model",338,226,180,hostCheckID)
	h.statusText=g.child("STATIC","Stopped",0,18,266,625,45,0)
	g.label("Client access key — paste into remote VS Code",18,318,620)
	h.access=g.child("EDIT","",0x00800000|0x00200000|0x1000|4|0x40,18,341,625,65,0)
	g.button("Copy access key",18,416,180,hostCopyID)
	g.label("The client only needs the relay address and this access key.",213,422,430)
}
func(h *modelHostGUI) fields()(hostSetup,error){
	slots,err:=strconv.Atoi(strings.TrimSpace(textOf(h.slots)))
	if err!=nil {return hostSetup{},fmt.Errorf("enter concurrent requests from 1 to 4")}
	return makeHostSetup(textOf(h.invitation),textOf(h.endpoint),textOf(h.apiKey),slots,h.setup)
}
func(h *modelHostGUI) refresh(){
	if h.running!=nil {set(h.statusText,h.running.status())}
}
func(h *modelHostGUI) command(id int){
	switch id {
	case hostStartID:
		if h.running!=nil{return}
		setup,err:=h.fields()
		if err!=nil {failure(h.hwnd,err);return}
		connectAddr:=""
		// Avoid public-IP hairpin routing if the relay is running in this same process.
		if rt:=h.relay.rt;rt!=nil&&rt.fingerprint==setup.Invitation.RelayFingerprint {
			host,port,e:=net.SplitHostPort(rt.address)
			if e==nil {
				if ip:=net.ParseIP(host);ip!=nil&&ip.IsUnspecified(){host="127.0.0.1"}
				connectAddr="https://"+net.JoinHostPort(host,port)
			}
		}
		running,key,err:=startInferenceHost(setup,h.relay.dir,connectAddr)
		if err!=nil {failure(h.hwnd,err);return}
		h.setup=setup;h.running=running;h.accessKey=key
		set(h.access,key)
		h.refresh()
	case hostStopID:
		h.stop()
		set(h.statusText,"Stopped")
	case hostCopyID:
		if h.accessKey==""{failure(h.hwnd,fmt.Errorf("start the model host first"));return}
		copyEdit(h.access)
	case hostCheckID:
		target,err:=normalizeHostTarget(textOf(h.endpoint))
		if err!=nil{failure(h.hwnd,err);return}
		setup:=hostSetup{Target:target,ModelAPIKey:textOf(h.apiKey)}
		go func(){if err:=checkHostModel(setup);err!=nil{failure(h.hwnd,err)}else{info(h.hwnd,"Local model discovery endpoint responded successfully.")}}()
	}
}
func(h *modelHostGUI) stop(){
	if h.running!=nil {h.running.stop();h.running=nil}
}
func modelHostProc(hwnd uintptr,msg uint32,wp,lp uintptr)uintptr{
	h:=activeModelHost
	if h!=nil&&h.hwnd==hwnd{
		switch msg{
		case 0x111:
			id:=int(wp&0xffff)
			if id>=hostStartID&&id<=hostCheckID{h.command(id)}
			return 0
		case 0x113:h.refresh();return 0
		case 0x2:
			h.stop()
			activeModelHost=nil
			return 0
		}
	}
	v,_,_:=defWindow.Call(hwnd,uintptr(msg),wp,lp)
	return v
}
