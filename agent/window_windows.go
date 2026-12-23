//go:build windows

// Windows oynasi: Win32 oyna + tizimdagi WebView2 (Windows 11 da va yangilangan Windows 10 da tayyor turadi).
package main

import (
	"encoding/json"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"syscall"
	"time"
	"unsafe"

	"github.com/jchv/go-webview2/pkg/edge"
	"github.com/jchv/go-webview2/webviewloader"
	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

var (
	pRegisterClassEx  = user32.NewProc("RegisterClassExW")
	pCreateWindowEx   = user32.NewProc("CreateWindowExW")
	pDefWindowProc    = user32.NewProc("DefWindowProcW")
	pDestroyWindow    = user32.NewProc("DestroyWindow")
	pPostQuit         = user32.NewProc("PostQuitMessage")
	pPostMessage      = user32.NewProc("PostMessageW")
	pGetMessage       = user32.NewProc("GetMessageW")
	pTranslateMessage = user32.NewProc("TranslateMessage")
	pDispatchMessage  = user32.NewProc("DispatchMessageW")
	pLoadImage        = user32.NewProc("LoadImageW")
	pLoadCursor       = user32.NewProc("LoadCursorW")
	pGetSystemMetrics = user32.NewProc("GetSystemMetrics")
	pGetPlacement     = user32.NewProc("GetWindowPlacement")
	pSetPlacement     = user32.NewProc("SetWindowPlacement")
	pIsIconic         = user32.NewProc("IsIconic")
	pAllowForeground  = user32.NewProc("AllowSetForegroundWindow")
	pGetDpiForSystem  = user32.NewProc("GetDpiForSystem")
	pMonitorFromRect  = user32.NewProc("MonitorFromRect")
	pCreateSolidBrush = windows.NewLazySystemDLL("gdi32.dll").NewProc("CreateSolidBrush")
	pCoInitEx         = windows.NewLazySystemDLL("ole32.dll").NewProc("CoInitializeEx")
)

type wndClassEx struct {
	size, style               uint32
	proc                      uintptr
	clsExtra, wndExtra        int32
	inst, icon, cursor, brush uintptr
	menu, name                *uint16
	iconSm                    uintptr
}
type point struct{ x, y int32 }
type wrect struct{ l, t, r, b int32 }
type wmsg struct {
	hwnd    uintptr
	message uint32
	wp, lp  uintptr
	time    uint32
	pt      point
	priv    uint32
}
type placement struct {
	Length, Flags, Show uint32
	Min, Max            [2]int32
	Normal              [4]int32
}

func allowForeground() { pAllowForeground.Call(^uintptr(0)) }

// windowSupported — WebView2 Windows 10 dan boshlab ishlaydi.
func windowSupported() bool { return windows.RtlGetVersion().MajorVersion >= 10 }

func openBrowserApp() {
	if b := findBrowser(); b != "" && exec.Command(b, "--app="+AppURL).Start() == nil {
		return
	}
	openURL(AppURL)
}

func downloadsDir() string {
	if k, err := registry.OpenKey(registry.CURRENT_USER, `Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders`, registry.QUERY_VALUE); err == nil {
		defer k.Close()
		if v, _, err := k.GetStringValue("{374DE290-123F-4565-9164-39C4925E467B}"); err == nil && v != "" {
			if e, err := registry.ExpandString(v); err == nil && e != "" {
				return e
			}
		}
	}
	return filepath.Join(os.Getenv("USERPROFILE"), "Downloads")
}

func webDataDir() string { return filepath.Join(os.Getenv("LOCALAPPDATA"), "FocusGate", "web") }

func hasWebView2() bool { v, err := webviewloader.GetInstalledVersion(); return err == nil && v != "" }

// ensureWebView2 — eski Windows 10 da WebView2 bo'lmasa, Microsoft'ning kichik o'rnatuvchisi jimgina qo'yib beradi.
func ensureWebView2() bool {
	if hasWebView2() {
		return true
	}
	res, err := (&http.Client{Timeout: 2 * time.Minute}).Get("https://go.microsoft.com/fwlink/p/?LinkId=2124703")
	if err != nil {
		return false
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return false
	}
	dir, err := os.MkdirTemp("", "focusgate-wv2")
	if err != nil {
		return false
	}
	defer os.RemoveAll(dir)
	p := filepath.Join(dir, "MicrosoftEdgeWebview2Setup.exe")
	f, err := os.Create(p)
	if err != nil {
		return false
	}
	_, err = io.Copy(f, io.LimitReader(res.Body, 32<<20))
	f.Close()
	if err != nil {
		return false
	}
	cmd := exec.Command(p, "/silent", "/install")
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	_ = cmd.Run()
	return hasWebView2()
}

func runWindow() {
	runtime.LockOSThread()
	pCoInitEx.Call(0, 2) // WebView2 STA oqim talab qiladi
	const (
		wmDestroy, wmMove, wmSize, wmSetFocus, wmClose, wmMinMax = 0x02, 0x03, 0x05, 0x07, 0x10, 0x24
		wmMoving, wmRun                                          = 0x0216, 0x8001
	)
	dpi, _, _ := pGetDpiForSystem.Call()
	if dpi == 0 {
		dpi = 96
	}
	px := func(n int) int { return n * int(dpi) / 96 }
	var (
		mu  sync.Mutex
		q   []func()
		web = edge.NewChromium()
		up  bool
	)
	place := filepath.Join(filepath.Dir(statePath()), "window.json")
	proc := syscall.NewCallback(func(h, m, wp, lp uintptr) uintptr {
		switch m {
		case wmSize:
			web.Resize()
		case wmMove, wmMoving:
			_ = web.NotifyParentWindowPositionChanged()
		case wmSetFocus:
			if up {
				web.Focus()
			}
		case wmMinMax:
			mm := (*[5]point)(*(*unsafe.Pointer)(unsafe.Pointer(&lp)))
			mm[3] = point{int32(px(420)), int32(px(520))}
			return 0
		case wmClose:
			var p placement
			p.Length = uint32(unsafe.Sizeof(p))
			if r, _, _ := pGetPlacement.Call(h, uintptr(unsafe.Pointer(&p))); r != 0 {
				if b, err := json.Marshal(p); err == nil {
					_ = os.WriteFile(place, b, 0o600)
				}
			}
			pDestroyWindow.Call(h)
			return 0
		case wmDestroy:
			pPostQuit.Call(0)
			return 0
		case wmRun:
			mu.Lock()
			fs := q
			q = nil
			mu.Unlock()
			for _, f := range fs {
				f()
			}
			return 0
		}
		r, _, _ := pDefWindowProc.Call(h, m, wp, lp)
		return r
	})
	inst, _, _ := windows.NewLazySystemDLL("kernel32.dll").NewProc("GetModuleHandleW").Call(0)
	cls, _ := windows.UTF16PtrFromString("FocusGateWindow")
	title, _ := windows.UTF16PtrFromString("Timelatch")
	ico, _ := windows.UTF16PtrFromString(appIconPath())
	load := func(n int) uintptr {
		h, _, _ := pLoadImage.Call(0, uintptr(unsafe.Pointer(ico)), 1, uintptr(px(n)), uintptr(px(n)), 0x10)
		return h
	}
	cur, _, _ := pLoadCursor.Call(0, 32512)
	brush, _, _ := pCreateSolidBrush.Call(0xFFFFFF)
	wc := wndClassEx{proc: proc, inst: inst, icon: load(32), iconSm: load(16), cursor: cur, brush: brush, name: cls}
	wc.size = uint32(unsafe.Sizeof(wc))
	pRegisterClassEx.Call(uintptr(unsafe.Pointer(&wc)))
	sw, _, _ := pGetSystemMetrics.Call(0)
	sh, _, _ := pGetSystemMetrics.Call(1)
	w, h := min(px(1180), int(sw)*9/10), min(px(800), int(sh)*85/100)
	hwnd, _, _ := pCreateWindowEx.Call(0, uintptr(unsafe.Pointer(cls)), uintptr(unsafe.Pointer(title)), 0x00CF0000,
		uintptr((int(sw)-w)/2), uintptr((int(sh)-h)/2), uintptr(w), uintptr(h), 0, 0, inst, 0)
	if hwnd == 0 {
		os.Exit(3)
	}
	shown := false
	if b, err := os.ReadFile(place); err == nil { // oxirgi joyi va o'lchami; ekran uzilgan bo'lsa — markazda
		var p placement
		if json.Unmarshal(b, &p) == nil && p.Length == uint32(unsafe.Sizeof(p)) && p.Normal[2]-p.Normal[0] > 200 && p.Normal[3]-p.Normal[1] > 200 {
			if mon, _, _ := pMonitorFromRect.Call(uintptr(unsafe.Pointer(&p.Normal)), 0); mon != 0 {
				if p.Show != 3 {
					p.Show = 1
				}
				p.Flags = 0
				r, _, _ := pSetPlacement.Call(hwnd, uintptr(unsafe.Pointer(&p)))
				shown = r != 0
			}
		}
	}
	if !shown {
		pShowWindow.Call(hwnd, 5)
	}
	pSetForegroundWindow.Call(hwnd)
	run := func(f func()) { mu.Lock(); q = append(q, f); mu.Unlock(); pPostMessage.Call(hwnd, wmRun, 0, 0) }
	loop := func(stop func() bool) {
		var m wmsg
		for !stop() {
			r, _, _ := pGetMessage.Call(uintptr(unsafe.Pointer(&m)), 0, 0, 0)
			if int32(r) <= 0 {
				os.Exit(0)
			}
			pTranslateMessage.Call(uintptr(unsafe.Pointer(&m)))
			pDispatchMessage.Call(uintptr(unsafe.Pointer(&m)))
		}
	}
	if !hasWebView2() {
		wait, _ := windows.UTF16PtrFromString("Timelatch — " + Tr("preparing"))
		user32.NewProc("SetWindowTextW").Call(hwnd, uintptr(unsafe.Pointer(wait)))
		done, ok := false, false
		go func() { r := ensureWebView2(); run(func() { done, ok = true, r }) }()
		loop(func() bool { return done })
		if !ok {
			os.Exit(3)
		}
		user32.NewProc("SetWindowTextW").Call(hwnd, uintptr(unsafe.Pointer(title)))
	}
	web.DataPath = webDataDir()
	_ = os.MkdirAll(web.DataPath, 0o700)
	web.MessageCallback = func(s string) {
		if strings.HasPrefix(s, "{") {
			childOut(s)
		}
	}
	if !web.Embed(hwnd) {
		os.Exit(3)
	}
	up = true
	if s, err := web.GetSettings(); err == nil {
		_ = s.PutAreDevToolsEnabled(os.Getenv("FOCUSGATE_DEV") != "")
		_ = s.PutIsStatusBarEnabled(false)
		_ = s.PutIsZoomControlEnabled(true)
	}
	web.Resize()
	web.Init(deskInit("chrome.webview.postMessage(JSON.stringify(o))"))
	web.Navigate(deskURL)
	web.Focus()
	childOut(`{"t":"_ready"}`)
	go childIn(func(c childCmd) {
		run(func() {
			switch c.T {
			case "show":
				if r, _, _ := pIsIconic.Call(hwnd); r != 0 {
					pShowWindow.Call(hwnd, 9)
				}
				pSetForegroundWindow.Call(hwnd)
				web.Focus()
			case "eval":
				web.Eval(c.JS)
			}
		})
	}, func() { pPostMessage.Call(hwnd, wmClose, 0, 0) })
	loop(func() bool { return false })
}
