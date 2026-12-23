// macOS'ga xos qismlar: faol ilova, jarayonlar, bildirishnoma, oynacha, avtoishga tushish (LaunchAgent), bitta nusxa.
// Dastur kalitlari Windows bilan bir xil ko'rinishda ("chrome.exe", "telegram.exe") — saytdagi qoidalar hamma tizimda ishlaydi.
package main

/*
#cgo CFLAGS: -fobjc-arc -mmacosx-version-min=11.0
#cgo LDFLAGS: -framework Cocoa -framework ApplicationServices -framework UserNotifications -framework WebKit -mmacosx-version-min=11.0
#include <stdlib.h>
#include "mac_darwin.h"
*/
import "C"

import (
	_ "embed"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

//go:embed assets/icon.png
var trayIcon []byte

const (
	osLabel  = "macOS"
	userEnv  = "USER"
	bundleID = "io.github.levelupday.focusgate"
)

type Foreground struct {
	HWND  uintptr // macOS'da oyna o'rniga ilova PID'i: butun ilova yashiriladi
	PID   uint32
	Path  string // /Applications/Google Chrome.app
	Exe   string // Windows bilan bir xil kalit: chrome.exe
	Title string
}

var noTrack = map[string]bool{"loginwindow.exe": true, "screensaverengine.exe": true, "dock.exe": true, "securityagent.exe": true,
	"usernotificationcenter.exe": true, "controlcenter.exe": true, "notificationcenter.exe": true}

// macAlias — ilova identifikatori → Windows'dagi kalit
var macAlias = map[string]string{
	"com.google.chrome": "chrome", "org.chromium.chromium": "chrome", "org.mozilla.firefox": "firefox", "com.microsoft.edgemac": "msedge",
	"com.brave.browser": "brave", "com.operasoftware.opera": "opera", "com.operasoftware.operagx": "opera_gx", "com.vivaldi.vivaldi": "vivaldi",
	"ru.yandex.desktop.yandex-browser": "yandex", "company.thebrowser.browser": "arc", "com.apple.safari": "safari",
	"ru.keepcoder.telegram": "telegram", "org.telegram.desktop": "telegram", "com.tdesktop.telegram": "telegram", "com.hnc.discord": "discord",
	"net.whatsapp.whatsapp": "whatsapp", "com.viber.osx": "viber", "com.skype.skype": "skype", "us.zoom.xos": "zoom",
	"com.tinyspeck.slackmacgap": "slack", "com.microsoft.teams2": "teams", "com.microsoft.teams": "teams", "com.spotify.client": "spotify",
	"com.valvesoftware.steam": "steam", "com.microsoft.vscode": "code", "com.obsproject.obs-studio": "obs64", "org.videolan.vlc": "vlc",
	"notion.id": "notion", "md.obsidian": "obsidian", "net.ankiweb.dtop": "anki", "com.figma.desktop": "figma", "com.postmanlabs.mac": "postman",
	"org.blenderfoundation.blender": "blender", "com.microsoft.word": "winword", "com.microsoft.excel": "excel", "com.microsoft.powerpoint": "powerpnt",
	"com.epicgames.epicgameslauncher": "epicgameslauncher",
	bundleID:                          "focusgate",
}

// macID — ("com.google.Chrome", "/Applications/Google Chrome.app") → "chrome.exe"
func macID(bundle, path string) string {
	if a, ok := macAlias[strings.ToLower(bundle)]; ok {
		return a + ".exe"
	}
	n := strings.ToLower(filepath.Base(path))
	if path == "" {
		n = strings.ToLower(bundle)
	}
	n = strings.ReplaceAll(strings.TrimSuffix(n, ".app"), " ", "-")
	if n == "" || n == "." {
		return ""
	}
	return n + ".exe"
}

func init() {
	Browsers["safari.exe"] = true
	for _, k := range []string{"finder", "dock", "loginwindow", "systemuiserver", "controlcenter", "notificationcenter", "windowmanager", "spotlight",
		"system-settings", "system-preferences", "terminal", "activity-monitor", "universalaccessauthwarn", "securityagent", "coreservicesuiagent"} {
		Protected[k+".exe"] = true
	}
	osLangFn = func() string {
		out, _ := exec.Command("/usr/bin/defaults", "read", "-g", "AppleLanguages").Output()
		l := strings.TrimLeft(string(out), "( \n\t\"")
		for _, k := range []string{"uz", "ru"} {
			if strings.HasPrefix(l, k) {
				return k
			}
		}
		return "en"
	}
}

func goStr(c *C.char) string {
	defer C.free(unsafe.Pointer(c))
	return C.GoString(c)
}

func withC(s string, f func(*C.char)) {
	c := C.CString(s)
	defer C.free(unsafe.Pointer(c))
	f(c)
}

func selfExe() string { return "focusgate.exe" }

func prettyExe(exe string) string {
	n := strings.TrimSuffix(exe, ".exe")
	if n == "" {
		return n
	}
	return strings.ToUpper(n[:1]) + n[1:]
}

func openURL(u string) { withC(u, func(c *C.char) { C.fgOpen(c) }) }

// ---------- Faol ilova ----------
func GetForeground() (Foreground, bool) {
	var pid C.int32_t
	bundle, path, _ := strings.Cut(goStr(C.fgFront(&pid)), "\t")
	id := macID(bundle, path)
	if pid == 0 || id == "" {
		return Foreground{}, false
	}
	fg := Foreground{HWND: uintptr(pid), PID: uint32(pid), Path: path, Exe: id}
	fg.Title = goStr(C.fgWindowTitle(pid))
	return fg, true
}

func IdleSeconds() uint32 { return uint32(C.fgIdle()) }

func CloseTab() {
	if fg, ok := GetForeground(); ok && Browsers[fg.Exe] {
		C.fgCmdW(C.int32_t(fg.PID))
	}
}

func Minimize(hwnd uintptr) { C.fgHide(C.int32_t(hwnd)) }
func Restore(hwnd uintptr)  { C.fgUnhide(C.int32_t(hwnd)) }

func activeSession() bool { return C.fgOnConsole() != 0 }

// trusted — Accessibility ruxsati: oyna sarlavhasi (sayt nomi) va ⌘W uchun kerak. Dasturlarni bloklash ruxsatsiz ham ishlaydi.
func trusted(prompt bool) bool {
	p := C.int(0)
	if prompt {
		p = 1
	}
	return C.fgTrusted(p) != 0
}

// askTrust — pullik Apple sertifikati bo'lmagani uchun har yangi versiya macOS'ga "boshqa ilova" bo'lib ko'rinadi:
// eski ruxsat ro'yxatda yoqiq turadi-yu, ishlamaydi. Shuning uchun eski yozuv tozalanib, qaytadan so'raladi.
func askTrust() {
	if trusted(false) {
		return
	}
	_ = exec.Command("/usr/bin/tccutil", "reset", "Accessibility", bundleID).Run()
	trusted(true)
}

func platformNote() string {
	if trusted(false) {
		return ""
	}
	return Tr("mac_ax")
}

// ---------- Jarayonlar ----------
type macProc struct {
	pid          uint32
	bundle, path string
}

func running() []macProc {
	var out []macProc
	for _, l := range strings.Split(goStr(C.fgRunning()), "\n") {
		f := strings.SplitN(l, "\t", 3)
		if len(f) != 3 {
			continue
		}
		if pid, err := strconv.ParseUint(f[0], 10, 32); err == nil {
			out = append(out, macProc{uint32(pid), f[1], f[2]})
		}
	}
	return out
}

// Processes — shu foydalanuvchining ilovalari: kalit → PID'lar. Tizimning ichki ilovalari (Dock, Spotlight...) kirmaydi.
func Processes() map[string][]uint32 {
	out := map[string][]uint32{}
	for _, p := range running() {
		if strings.HasPrefix(p.path, "/System/Library/") {
			continue
		}
		if id := macID(p.bundle, p.path); id != "" {
			out[id] = append(out[id], p.pid)
		}
	}
	return out
}

func processPath(pid uint32) string {
	for _, p := range running() {
		if p.pid == pid {
			return p.path
		}
	}
	return ""
}

// CloseSoft — ilovadan "Quit" so'raladi: saqlanmagan ish bo'lsa, u o'zi so'raydi. Oynasiz yordamchi jarayonlarga tegilmaydi.
func CloseSoft(pid uint32) { C.fgQuit(C.int32_t(pid)) }

// Kill — avval SIGTERM, 2 s dan keyin ham tirik bo'lsa — SIGKILL.
func Kill(pid uint32) error {
	if err := syscall.Kill(int(pid), syscall.SIGTERM); err != nil {
		return err
	}
	go func() {
		for i := 0; i < 20; i++ {
			if syscall.Kill(int(pid), 0) != nil {
				return
			}
			time.Sleep(100 * time.Millisecond)
		}
		_ = syscall.Kill(int(pid), syscall.SIGKILL)
	}()
	return nil
}

func FileDescription(path string) string {
	if !strings.HasSuffix(path, ".app") {
		return ""
	}
	return appInfo(path).name
}

// ---------- Bitta nusxa ----------
var lockFile *os.File

func SingleInstance() bool {
	dir := filepath.Dir(statePath())
	_ = os.MkdirAll(dir, 0o755)
	f, err := os.OpenFile(filepath.Join(dir, "agent.lock"), os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return true
	}
	if syscall.Flock(int(f.Fd()), syscall.LOCK_EX|syscall.LOCK_NB) != nil {
		f.Close()
		return false
	}
	lockFile = f
	return true
}

// ---------- Bildirishnoma va oynacha ----------
func toast(title, body string) {
	withC(title, func(t *C.char) { withC(body, func(b *C.char) { C.fgNotify(t, b) }) })
}

//export goNotifyFallback
func goNotifyFallback(t, b *C.char) {
	cmd := exec.Command("/usr/bin/osascript", "-e", "on run a", "-e", "display notification (item 2 of a) with title (item 1 of a)", "-e", "end run",
		"--", C.GoString(t), C.GoString(b))
	if cmd.Start() == nil {
		go func() { _ = cmd.Wait() }()
	}
}

// MessageBox — Qaytaradi: 1=OK, 6=Ha, 7=Yo'q (Windows bilan bir xil).
func MessageBox(title, text string, flags uintptr) int {
	q := flags&0x0f == 0x04 || flags&0x0f == 0x03
	btn := `buttons {"OK"} default button 1`
	if q {
		btn = `buttons {item 4 of a, item 3 of a} default button 2`
	}
	out, err := exec.Command("/usr/bin/osascript", "-e", "on run a", "-e", "activate", "-e",
		"button returned of (display dialog (item 2 of a) with title (item 1 of a) "+btn+")", "-e", "end run",
		"--", title, text, Tr("yes"), Tr("no")).Output()
	if !q {
		return 1
	}
	if err == nil && strings.TrimSpace(string(out)) == Tr("yes") {
		return 6
	}
	return 7
}

// ---------- Avtoishga tushish (LaunchAgent) ----------
func autostartFile() string {
	home, _ := os.UserHomeDir()
	return filepath.Join(home, "Library", "LaunchAgents", bundleID+".plist")
}

func AutostartEnabled() bool {
	_, err := os.Stat(autostartFile())
	return err == nil
}

func SetAutostart(on bool, exe string) error {
	f := autostartFile()
	if !on {
		if err := os.Remove(f); err != nil && !os.IsNotExist(err) {
			return err
		}
		return nil
	}
	_ = os.MkdirAll(filepath.Dir(f), 0o755)
	esc := strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;").Replace(exe)
	return os.WriteFile(f, []byte(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
	<key>Label</key><string>`+bundleID+`</string>
	<key>AssociatedBundleIdentifiers</key><string>`+bundleID+`</string>
	<key>ProgramArguments</key><array><string>`+esc+`</string><string>--background</string></array>
	<key>RunAtLoad</key><true/>
	<key>LimitLoadToSessionType</key><string>Aqua</string>
	<key>ProcessType</key><string>Interactive</string>
</dict></plist>
`), 0o644)
}
