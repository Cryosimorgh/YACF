//go:build windows

package main

import (
	"context"
	"fmt"
	"os"
	"runtime"
	"strings"
	"syscall"
	"unsafe"
)

var user32 = syscall.NewLazyDLL("user32.dll")
var kernel32 = syscall.NewLazyDLL("kernel32.dll")
var gdi32 = syscall.NewLazyDLL("gdi32.dll")
var createWindow = user32.NewProc("CreateWindowExW")
var sendMessage = user32.NewProc("SendMessageW")
var postMessage = user32.NewProc("PostMessageW")
var setText = user32.NewProc("SetWindowTextW")
var textLength = user32.NewProc("GetWindowTextLengthW")
var getText = user32.NewProc("GetWindowTextW")
var enableWindow = user32.NewProc("EnableWindow")
var moveWindow = user32.NewProc("MoveWindow")
var defWindow = user32.NewProc("DefWindowProcW")
var messageBox = user32.NewProc("MessageBoxW")

const (
	wmDestroy  = 2
	wmSize     = 5
	wmCommand  = 0x111
	wmFont     = 0x30
	wmEvent    = 0x8001
	wsChild    = 0x40000000
	wsVisible  = 0x10000000
	wsBorder   = 0x00800000
	wsTab      = 0x00010000
	wsVScroll  = 0x00200000
	esMulti    = 4
	esAutoV    = 0x40
	esAutoH    = 0x80
	esPassword = 0x20
	esReadOnly = 0x800
	bsCheck    = 3
)
const (
	idSend     = 100
	idCancel   = 101
	idNew      = 102
	idLoad     = 103
	idGraph    = 104
	idApprove  = 105
	idDeny     = 106
	idRemember = 107
	idMemory   = 108
)

type point struct{ X, Y int32 }
type msg struct {
	Hwnd           uintptr
	Message        uint32
	WParam, LParam uintptr
	Time           uint32
	Pt             point
	Private        uint32
}
type wndClass struct {
	Size, Style                                               uint32
	Proc                                                      uintptr
	ClsExtra, WndExtra                                        int32
	Instance, Icon, Cursor, Background, Menu, Name, SmallIcon uintptr
}
type gui struct {
	hwnd     uintptr
	controls map[string]uintptr
	store    Store
	session  Session
	events   chan Event
	cancel   context.CancelFunc
	approval *Approval
	busy     bool
	stream   string
}

var app *gui

func wide(s string) *uint16 {
	p, _ := syscall.UTF16PtrFromString(strings.ReplaceAll(s, "\x00", "�"))
	return p
}
func ptr(s string) uintptr { return uintptr(unsafe.Pointer(wide(s))) }
func (g *gui) text(k string) string {
	h := g.controls[k]
	n, _, _ := textLength.Call(h)
	if n > 2<<20 {
		n = 2 << 20
	}
	b := make([]uint16, n+1)
	getText.Call(h, uintptr(unsafe.Pointer(&b[0])), n+1)
	return syscall.UTF16ToString(b)
}
func (g *gui) set(k, s string) {
	p := wide(strings.ReplaceAll(strings.ReplaceAll(s, "\r\n", "\n"), "\n", "\r\n"))
	setText.Call(g.controls[k], uintptr(unsafe.Pointer(p)))
	runtime.KeepAlive(p)
}
func (g *gui) check(k string) bool {
	v, _, _ := sendMessage.Call(g.controls[k], 0xF0, 0, 0)
	return v == 1
}
func (g *gui) control(k, class, label string, style uintptr, id int) {
	p, q := wide(class), wide(label)
	h, _, _ := createWindow.Call(0, uintptr(unsafe.Pointer(p)), uintptr(unsafe.Pointer(q)), wsChild|wsVisible|style, 0, 0, 10, 10, g.hwnd, uintptr(id), 0, 0)
	runtime.KeepAlive(p)
	runtime.KeepAlive(q)
	g.controls[k] = h
	font, _, _ := gdi32.NewProc("GetStockObject").Call(17)
	sendMessage.Call(h, wmFont, font, 1)
}
func (g *gui) layout(w, h int) {
	if w < 600 {
		w = 600
	}
	if h < 600 {
		h = 600
	}
	place := func(k string, x, y, w, h int) {
		moveWindow.Call(g.controls[k], uintptr(x), uintptr(y), uintptr(w), uintptr(h), 1)
	}
	x := 125
	wid := w - x - 12
	for i, k := range []string{"endpoint", "model", "key", "workspace", "session"} {
		y := 12 + i*30
		place(k+"label", 12, y, 110, 24)
		place(k, x, y, wid, 24)
	}
	place("act", 12, 164, 210, 25)
	place("usememory", 230, 164, 240, 25)
	place("new", 12, 194, 100, 27)
	place("load", 118, 194, 100, 27)
	place("graph", 224, 194, 120, 27)
	place("remember", 350, 194, 120, 27)
	place("memory", 476, 194, 100, 27)
	place("status", 12, 227, w-24, 24)
	place("chat", 12, 255, w-24, h-430)
	place("prompt", 12, h-166, w-24, 92)
	place("send", 12, h-66, 120, 32)
	place("cancel", 138, h-66, 120, 32)
	place("approve", 264, h-66, 140, 32)
	place("deny", 410, h-66, 120, 32)
}
func (g *gui) setBusy(v bool) {
	g.busy = v
	for _, k := range []string{"send", "new", "load", "graph", "remember", "memory", "endpoint", "model", "key", "workspace", "session", "act", "usememory"} {
		b := uintptr(1)
		if v {
			b = 0
		}
		enableWindow.Call(g.controls[k], b)
	}
	b := uintptr(0)
	if v {
		b = 1
	}
	enableWindow.Call(g.controls["cancel"], b)
	g.setApproval(nil)
}
func (g *gui) setApproval(a *Approval) {
	g.approval = a
	b := uintptr(0)
	if a != nil {
		b = 1
	}
	enableWindow.Call(g.controls["approve"], b)
	enableWindow.Call(g.controls["deny"], b)
}
func (g *gui) render() {
	var b strings.Builder
	for _, m := range g.session.History {
		if m.Role == "tool" {
			fmt.Fprintf(&b, "\n[tool] %s\n", m.Content)
		} else {
			fmt.Fprintf(&b, "\n%s: %s\n", strings.ToUpper(m.Role), m.Content)
			for _, c := range m.ToolCalls {
				fmt.Fprintf(&b, "  [tool: %s]\n", c.Function.Name)
			}
		}
	}
	if g.stream != "" {
		b.WriteString("\nASSISTANT: " + g.stream)
	}
	if g.approval != nil {
		b.WriteString("\n\nAPPROVAL REQUIRED:\n" + g.approval.Description)
	}
	s := b.String()
	r := []rune(s)
	if len(r) > 300000 {
		r = r[len(r)-300000:]
		s = "[older display truncated; session history retained]\n" + string(r)
	}
	g.set("chat", s)
	sendMessage.Call(g.controls["chat"], 0xB1, ^uintptr(0), ^uintptr(0))
	sendMessage.Call(g.controls["chat"], 0xB7, 0, 0)
}
func (g *gui) publish(e Event) { g.events <- e; postMessage.Call(g.hwnd, wmEvent, 0, 0) }
func (g *gui) drain() {
	for {
		select {
		case e := <-g.events:
			if e.Status != "" {
				g.set("status", e.Status)
			}
			if e.Text != "" {
				g.stream += e.Text
				g.render()
			}
			if e.History != nil {
				g.session.History = e.History
				g.stream = ""
				if err := g.store.save(&g.session); err != nil {
					g.set("status", "Save failed: "+err.Error())
					if g.cancel != nil {
						g.cancel()
					}
				}
				g.render()
			}
			if e.Approval != nil {
				g.setApproval(e.Approval)
				g.set("status", "Review entire replacement in chat, then approve or deny")
				g.render()
			}
			if e.Done {
				g.setBusy(false)
				g.cancel = nil
				if e.Err != nil {
					g.set("status", e.Err.Error())
				} else {
					g.set("status", "Complete")
				}
				g.render()
			}
		default:
			return
		}
	}
}
func (g *gui) start() error {
	if g.busy {
		return nil
	}
	prompt := strings.TrimSpace(g.text("prompt"))
	if prompt == "" {
		return fmt.Errorf("enter a task")
	}
	cfg := Config{g.text("endpoint"), g.text("model"), g.text("key")}
	if e := cfg.validate(); e != nil {
		return e
	}
	w, e := openWorkspace(strings.TrimSpace(g.text("workspace")))
	if e != nil {
		return e
	}
	root := ""
	if w != nil {
		root = w.Root
		if e = g.store.loadGraph(w); e != nil {
			return e
		}
	}
	if g.session.ID == "" {
		g.session = Session{ID: id(), Title: prompt, Workspace: root}
		g.set("session", g.session.ID)
	} else if root != g.session.Workspace {
		return fmt.Errorf("workspace changed; use New session")
	}
	var memory []Memory
	if g.check("usememory") {
		memory, e = g.store.memory()
		if e != nil {
			return e
		}
	}
	if g.check("usememory") && len(memory) > 100 {
		return fmt.Errorf("too many global memories")
	}
	ctx, cancel := context.WithCancel(context.Background())
	g.cancel = cancel
	g.set("prompt", "")
	g.setBusy(true)
	history := append([]Message(nil), g.session.History...)
	act := g.check("act")
	go func() {
		e := run(ctx, cfg, history, prompt, Options{w, act, memory, 96000}, g.publish)
		g.publish(Event{Done: true, Err: e})
	}()
	return nil
}
func (g *gui) command(id int) {
	var e error
	switch id {
	case idSend:
		e = g.start()
	case idCancel:
		if g.cancel != nil {
			g.cancel()
		}
		g.setApproval(nil)
		g.set("status", "Cancelling")
	case idNew:
		if !g.busy {
			g.session = Session{}
			g.stream = ""
			g.set("session", "")
			g.render()
		}
	case idLoad:
		if !g.busy {
			key := strings.TrimSpace(g.text("session"))
			if key == "" {
				var sessions []Session
				sessions, e = g.store.sessions()
				if e == nil {
					var b strings.Builder
					for _, s := range sessions {
						fmt.Fprintf(&b, "%s  %s\n", s.ID, s.Title)
					}
					g.set("chat", b.String())
					g.set("status", "Enter session ID and click Load / list")
				}
			} else {
				var s Session
				s, e = g.store.load(key)
				if e == nil {
					g.session = s
					g.set("workspace", s.Workspace)
					g.stream = ""
					g.render()
				}
			}
		}
	case idGraph:
		if !g.busy {
			var w *Workspace
			w, e = openWorkspace(strings.TrimSpace(g.text("workspace")))
			if e == nil && w == nil {
				e = fmt.Errorf("workspace required")
			}
			if e == nil {
				g.setBusy(true)
				g.set("status", "Indexing project")
				go func() {
					graph, e := w.index()
					if e == nil {
						e = g.store.saveGraph(w, graph)
					}
					if e == nil {
						g.publish(Event{Status: fmt.Sprintf("Indexed %d files, %d symbols; truncated %t", graph.Files, len(graph.Symbols), graph.Truncated)})
					}
					g.publish(Event{Done: true, Err: e})
				}()
			}
		}
	case idApprove, idDeny:
		if g.approval != nil {
			g.approval.Reply <- id == idApprove
			g.setApproval(nil)
			g.render()
		}
	case idRemember:
		if !g.busy {
			e = g.store.remember("instruction", g.text("prompt"))
			if e == nil {
				g.set("prompt", "")
				g.set("status", "Saved global instruction; enable memory to use it")
			}
		}
	case idMemory:
		if !g.busy {
			var m []Memory
			m, e = g.store.memory()
			if e == nil {
				var b strings.Builder
				for i, x := range m {
					fmt.Fprintf(&b, "%d %s: %s\n", i, x.Category, x.Text)
				}
				g.set("chat", b.String())
				g.set("status", "Global memory; CLI --forget INDEX removes entries")
			}
		}
	}
	if e != nil {
		g.set("status", e.Error())
	}
}
func windowProc(h uintptr, m uint32, w, l uintptr) uintptr {
	if app != nil {
		switch m {
		case wmSize:
			if len(app.controls) > 0 {
				app.layout(int(l&0xffff), int((l>>16)&0xffff))
			}
			return 0
		case wmCommand:
			if w>>16 == 0 {
				app.command(int(w & 0xffff))
			}
			return 0
		case wmEvent:
			app.drain()
			return 0
		case wmDestroy:
			if app.cancel != nil {
				app.cancel()
			}
			user32.NewProc("PostQuitMessage").Call(0)
			return 0
		}
	}
	r, _, _ := defWindow.Call(h, uintptr(m), w, l)
	return r
}
func desktop() bool {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	s, e := newStore()
	if e != nil {
		messageBox.Call(0, ptr(e.Error()), ptr("RimeForge"), 0x10)
		return true
	}
	app = &gui{controls: map[string]uintptr{}, store: s, events: make(chan Event, 128)}
	instance, _, _ := kernel32.NewProc("GetModuleHandleW").Call(0)
	name := wide("RimeForgeGoWindow")
	cursor, _, _ := user32.NewProc("LoadCursorW").Call(0, 32512)
	wc := wndClass{Size: uint32(unsafe.Sizeof(wndClass{})), Proc: syscall.NewCallback(windowProc), Instance: instance, Cursor: cursor, Background: 6, Name: uintptr(unsafe.Pointer(name))}
	atom, _, _ := user32.NewProc("RegisterClassExW").Call(uintptr(unsafe.Pointer(&wc)))
	if atom == 0 {
		return false
	}
	title := wide("RimeForge Go — Native Desktop Preview")
	h, _, _ := createWindow.Call(0, uintptr(unsafe.Pointer(name)), uintptr(unsafe.Pointer(title)), 0x00CF0000, 100, 80, 1120, 850, 0, 0, instance, 0)
	runtime.KeepAlive(name)
	runtime.KeepAlive(title)
	if h == 0 {
		return false
	}
	app.hwnd = h
	for i, k := range []string{"endpoint", "model", "key", "workspace", "session"} {
		labels := []string{"API endpoint", "Model ID", "API key", "Workspace", "Session ID"}
		app.control(k+"label", "STATIC", labels[i], 0, 0)
		style := uintptr(wsBorder | wsTab | esAutoH)
		if k == "key" {
			style |= esPassword
		}
		app.control(k, "EDIT", "", style, 0)
	}
	app.set("endpoint", "https://api.openai.com/v1/chat/completions")
	app.set("model", os.Getenv("RIMEFORGE_MODEL"))
	app.set("key", os.Getenv("RIMEFORGE_API_KEY"))
	app.control("act", "BUTTON", "Act mode (approve writes)", bsCheck|wsTab, 0)
	app.control("usememory", "BUTTON", "Include permanent memory", bsCheck|wsTab, 0)
	for _, b := range []struct {
		k, label string
		id       int
	}{{"new", "New session", idNew}, {"load", "Load / list", idLoad}, {"graph", "Graphize project", idGraph}, {"remember", "Save instruction", idRemember}, {"memory", "Show memory", idMemory}, {"send", "Send", idSend}, {"cancel", "Cancel", idCancel}, {"approve", "Approve write", idApprove}, {"deny", "Deny write", idDeny}} {
		app.control(b.k, "BUTTON", b.label, wsTab, b.id)
	}
	app.control("status", "STATIC", "Ready — workspace contents may be sent to your provider", 0, 0)
	app.control("chat", "EDIT", "", wsBorder|wsVScroll|esMulti|esAutoV|esReadOnly, 0)
	app.control("prompt", "EDIT", "", wsBorder|wsTab|wsVScroll|esMulti|esAutoV, 0)
	sendMessage.Call(app.controls["chat"], 0xC5, 1000000, 0)
	sendMessage.Call(app.controls["prompt"], 0xC5, 131072, 0)
	app.layout(1100, 800)
	app.setBusy(false)
	user32.NewProc("ShowWindow").Call(h, 5)
	user32.NewProc("UpdateWindow").Call(h)
	var m msg
	for {
		r, _, _ := user32.NewProc("GetMessageW").Call(uintptr(unsafe.Pointer(&m)), 0, 0, 0)
		if int32(r) <= 0 {
			break
		}
		user32.NewProc("TranslateMessage").Call(uintptr(unsafe.Pointer(&m)))
		user32.NewProc("DispatchMessageW").Call(uintptr(unsafe.Pointer(&m)))
	}
	return true
}
