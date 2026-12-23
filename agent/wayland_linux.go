// Linux Wayland: faol oyna va bo'sh turish vaqti. Wayland'da buning umumiy usuli yo'q, shuning uchun har muhitning o'z yo'li:
// GNOME — kichik Shell kengaytmasi (D-Bus), KDE Plasma — KWin skripti (D-Bus), Sway — i3 IPC, Hyprland — o'z soketi.
// Bo'sh turish vaqti: Mutter IdleMonitor yoki ext-idle-notify-v1 (to'g'ridan-to'g'ri Wayland protokoli).
package main

import (
	"bufio"
	"embed"
	"encoding/binary"
	"encoding/json"
	"errors"
	"io"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/godbus/dbus/v5"
)

//go:embed assets/gnome
var gnomeFS embed.FS

const (
	fgBus     = "uz.focusgate.Agent"
	fgPath    = "/uz/focusgate/Window"
	fgIface   = "uz.focusgate.Window"
	gnomeUUID = "focusgate@levelupday.github.io"
	kwinName  = "focusgate"
)

// wlWin — faol oyna. ID: muhitning o'z belgisi (Minimize/Restore uchun).
type wlWin struct {
	PID   uint32
	Class string
	Title string
	ID    string
}

// wlBackend — muhit bilan ishlash yo'li. active: ok=false — javob yo'q (muhit uzildi), PID=0 — faol oyna yo'q.
type wlBackend interface {
	active() (w wlWin, ok bool)
	minimize(id string)
	restore(id string)
}

var wl struct {
	mu    sync.Mutex
	b     wlBackend
	tried time.Time
	ids   map[uintptr]string // Foreground.HWND → oyna belgisi
	next  uintptr
}

func isWayland() bool {
	return os.Getenv("WAYLAND_DISPLAY") != "" || os.Getenv("XDG_SESSION_TYPE") == "wayland"
}

func desktopHas(s string) bool {
	return strings.Contains(strings.ToLower(os.Getenv("XDG_CURRENT_DESKTOP")+":"+os.Getenv("XDG_SESSION_DESKTOP")), s)
}

// wlGet — mos yo'lni topadi (topilmasa 20 soniyada bir qayta urinadi: agent grafik muhitdan oldin ishga tushishi mumkin).
func wlGet() wlBackend {
	if wl.b != nil || !isWayland() || time.Since(wl.tried) < 20*time.Second {
		return wl.b
	}
	wl.tried = time.Now()
	for _, f := range []func() wlBackend{newSway, newHypr, newKWin, newGnome} {
		if b := f(); b != nil {
			if _, ok := b.active(); ok {
				wl.b = b
				break
			}
		}
	}
	return wl.b
}

// wlForeground — Wayland orqali faol oyna. handled=false — bu yo'l ishlamadi, X11 bilan urinib ko'riladi.
func wlForeground() (fg Foreground, ok, handled bool) {
	wl.mu.Lock()
	defer wl.mu.Unlock()
	b := wlGet()
	if b == nil {
		return
	}
	w, alive := b.active()
	if !alive {
		wl.b, wl.tried = nil, time.Time{}
		return
	}
	if w.PID == 0 {
		return Foreground{}, false, true
	}
	path := procExe(w.PID)
	exe := ""
	if path != "" {
		exe = linuxID(filepath.Base(path))
	} else {
		exe = linuxID(w.Class)
	}
	if exe == "" {
		return Foreground{}, false, true
	}
	return Foreground{HWND: wlHandle(w.ID), PID: w.PID, Path: path, Exe: exe, Title: w.Title}, true, true
}

func wlHandle(id string) uintptr {
	for h, s := range wl.ids {
		if s == id {
			return h
		}
	}
	if wl.ids == nil || len(wl.ids) > 500 {
		wl.ids = map[uintptr]string{}
	}
	wl.next++
	wl.ids[wl.next] = id
	return wl.next
}

// wlWindow — oynani yig'ish/qaytarish; false — Wayland yo'li ishlamayapti (X11 bajaradi).
func wlWindow(h uintptr, min bool) bool {
	wl.mu.Lock()
	defer wl.mu.Unlock()
	if wl.b == nil {
		return false
	}
	if id := wl.ids[h]; id != "" {
		if min {
			wl.b.minimize(id)
		} else {
			wl.b.restore(id)
		}
	}
	return true
}

func wlWorks() bool {
	wl.mu.Lock()
	defer wl.mu.Unlock()
	return wlGet() != nil
}

func runtimeDir() string {
	if d := os.Getenv("XDG_RUNTIME_DIR"); d != "" {
		return d
	}
	return "/run/user/" + strconv.Itoa(os.Getuid())
}

func newest(pattern string) string {
	l, _ := filepath.Glob(pattern)
	best, at := "", time.Time{}
	for _, p := range l {
		if st, err := os.Stat(p); err == nil && st.ModTime().After(at) {
			best, at = p, st.ModTime()
		}
	}
	return best
}

func dialUnix(p string) (net.Conn, error) {
	c, err := net.DialTimeout("unix", p, time.Second)
	if err == nil {
		_ = c.SetDeadline(time.Now().Add(2 * time.Second))
	}
	return c, err
}

// ---------- Sway (i3 IPC) ----------
type swayB struct{ sock string }

func newSway() wlBackend {
	s := os.Getenv("SWAYSOCK")
	if _, err := os.Stat(s); s == "" || err != nil {
		if !desktopHas("sway") {
			return nil
		}
		s = newest(filepath.Join(runtimeDir(), "sway-ipc.*.sock"))
	}
	if s == "" {
		return nil
	}
	return &swayB{s}
}

func (b *swayB) call(typ uint32, body string) ([]byte, error) {
	c, err := dialUnix(b.sock)
	if err != nil {
		return nil, err
	}
	defer c.Close()
	h := append([]byte("i3-ipc"), make([]byte, 8)...)
	binary.LittleEndian.PutUint32(h[6:], uint32(len(body)))
	binary.LittleEndian.PutUint32(h[10:], typ)
	if _, err = c.Write(append(h, body...)); err != nil {
		return nil, err
	}
	if _, err = io.ReadFull(c, h); err != nil {
		return nil, err
	}
	n := binary.LittleEndian.Uint32(h[6:])
	if n > 32<<20 {
		return nil, errors.New("sway: javob juda katta")
	}
	out := make([]byte, n)
	_, err = io.ReadFull(c, out)
	return out, err
}

type swayNode struct {
	ID       int64      `json:"id"`
	PID      uint32     `json:"pid"`
	Name     string     `json:"name"`
	AppID    string     `json:"app_id"`
	Focused  bool       `json:"focused"`
	Nodes    []swayNode `json:"nodes"`
	Floating []swayNode `json:"floating_nodes"`
	Props    struct {
		Class string `json:"class"`
	} `json:"window_properties"`
}

func (n *swayNode) find() *swayNode {
	if n.Focused {
		return n
	}
	for _, l := range [][]swayNode{n.Nodes, n.Floating} {
		for i := range l {
			if f := l[i].find(); f != nil {
				return f
			}
		}
	}
	return nil
}

func (b *swayB) active() (wlWin, bool) {
	raw, err := b.call(4, "") // GET_TREE
	var t swayNode
	if err != nil || json.Unmarshal(raw, &t) != nil {
		return wlWin{}, false
	}
	f := t.find()
	if f == nil || f.PID == 0 {
		return wlWin{}, true
	}
	cls := f.AppID
	if cls == "" {
		cls = f.Props.Class
	}
	return wlWin{f.PID, cls, f.Name, strconv.FormatInt(f.ID, 10)}, true
}

func (b *swayB) minimize(id string) { _, _ = b.call(0, "[con_id="+id+"] move scratchpad") }
func (b *swayB) restore(id string)  { _, _ = b.call(0, "[con_id="+id+"] scratchpad show") }

// ---------- Hyprland ----------
type hyprB struct{ sock string }

func newHypr() wlBackend {
	sig := os.Getenv("HYPRLAND_INSTANCE_SIGNATURE")
	if sig == "" && !desktopHas("hyprland") {
		return nil
	}
	if sig == "" {
		sig = "*"
	}
	for _, d := range []string{filepath.Join(runtimeDir(), "hypr"), "/tmp/hypr"} {
		if s := newest(filepath.Join(d, sig, ".socket.sock")); s != "" {
			return &hyprB{s}
		}
	}
	return nil
}

func (b *hyprB) call(cmd string) ([]byte, error) {
	c, err := dialUnix(b.sock)
	if err != nil {
		return nil, err
	}
	defer c.Close()
	if _, err = c.Write([]byte(cmd)); err != nil {
		return nil, err
	}
	return io.ReadAll(c)
}

func (b *hyprB) active() (wlWin, bool) {
	raw, err := b.call("j/activewindow")
	if err != nil {
		return wlWin{}, false
	}
	var w struct {
		Address, Class, Title string
		PID                   int64
	}
	if json.Unmarshal(raw, &w) != nil || w.PID <= 0 {
		return wlWin{}, true
	}
	return wlWin{uint32(w.PID), w.Class, w.Title, w.Address}, true
}

func (b *hyprB) minimize(id string) {
	_, _ = b.call("dispatch movetoworkspacesilent special:focusgate,address:" + id)
}
func (b *hyprB) restore(id string) {
	_, _ = b.call("dispatch movetoworkspace e+0,address:" + id)
	_, _ = b.call("dispatch focuswindow address:" + id)
}

// ---------- KDE Plasma (KWin skripti: oyna almashganda bizga D-Bus orqali aytadi) ----------
const kwinJS = `var cur = null;
function send() { callDBus("` + fgBus + `", "` + fgPath + `", "` + fgIface + `", "Active", cur ? String(cur.pid) : "0", cur ? String(cur.resourceClass) : "", cur ? String(cur.caption) : "", cur ? String(cur.internalId) : ""); }
function on(w) { if (cur) { try { cur.captionChanged.disconnect(send); } catch (e) {} } cur = w || null; if (cur) cur.captionChanged.connect(send); send(); }
if (workspace.windowActivated) { workspace.windowActivated.connect(on); on(workspace.activeWindow); }
else { workspace.clientActivated.connect(on); on(workspace.activeClient); }
`

type kwinB struct {
	c     *dbus.Conn
	mu    sync.Mutex
	w     wlWin
	check time.Time
	n     int
}

// Active — KWin skripti chaqiradi.
func (b *kwinB) Active(pid, class, title, id string) *dbus.Error {
	p, _ := strconv.ParseUint(pid, 10, 32)
	b.mu.Lock()
	b.w = wlWin{uint32(p), class, title, id}
	b.mu.Unlock()
	return nil
}

func newKWin() wlBackend {
	if !desktopHas("kde") && !desktopHas("plasma") {
		return nil
	}
	c, err := dbus.SessionBus()
	if err != nil {
		return nil
	}
	b := &kwinB{c: c}
	if c.Export(b, fgPath, fgIface) != nil {
		return nil
	}
	if r, err := c.RequestName(fgBus, dbus.NameFlagReplaceExisting|dbus.NameFlagAllowReplacement); err != nil || (r != dbus.RequestNameReplyPrimaryOwner && r != dbus.RequestNameReplyAlreadyOwner) {
		return nil
	}
	if !b.run(kwinName, kwinJS) {
		return nil
	}
	b.check = time.Now()
	time.Sleep(200 * time.Millisecond) // birinchi xabar kelib ulgursin
	return b
}

// run — skriptni KWin'ga yuklab ishga tushiradi.
func (b *kwinB) run(name, js string) bool {
	f := filepath.Join(filepath.Dir(statePath()), name+".kwin.js")
	_ = os.MkdirAll(filepath.Dir(f), 0o700)
	if os.WriteFile(f, []byte(js), 0o600) != nil {
		return false
	}
	o := b.c.Object("org.kde.KWin", "/Scripting")
	_ = o.Call("org.kde.kwin.Scripting.unloadScript", 0, name).Err
	var id int32
	if o.Call("org.kde.kwin.Scripting.loadScript", 0, f, name).Store(&id) != nil || id < 0 {
		return false
	}
	return o.Call("org.kde.kwin.Scripting.start", 0).Err == nil
}

func (b *kwinB) active() (wlWin, bool) {
	if time.Since(b.check) > 30*time.Second { // KWin qayta ishga tushgan bo'lsa — skript yo'qoladi
		b.check = time.Now()
		var on bool
		if b.c.Object("org.kde.KWin", "/Scripting").Call("org.kde.kwin.Scripting.isScriptLoaded", 0, kwinName).Store(&on) != nil || !on {
			return wlWin{}, false
		}
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.w, true
}

func (b *kwinB) each(id, act string) {
	q, _ := json.Marshal(id)
	b.n++
	b.run("focusgate-act"+strconv.Itoa(b.n%4), `var l = workspace.windowList ? workspace.windowList() : workspace.clientList();
for (var i = 0; i < l.length; i++) if (String(l[i].internalId) === `+string(q)+`) { `+act+` }
`)
}
func (b *kwinB) minimize(id string) { b.each(id, "l[i].minimized = true;") }
func (b *kwinB) restore(id string) {
	b.each(id, `l[i].minimized = false; if (workspace.windowList) workspace.activeWindow = l[i]; else workspace.activeClient = l[i];`)
}

// ---------- GNOME (Shell kengaytmasi: assets/gnome) ----------
type gnomeB struct{ o dbus.BusObject }

func newGnome() wlBackend {
	if !desktopHas("gnome") {
		return nil
	}
	c, err := dbus.SessionBus()
	if err != nil {
		return nil
	}
	return &gnomeB{c.Object("org.gnome.Shell", fgPath)}
}

func (b *gnomeB) active() (wlWin, bool) {
	var w wlWin
	if b.o.Call(fgIface+".Get", 0).Store(&w.PID, &w.Class, &w.Title, &w.ID) != nil {
		return wlWin{}, false
	}
	return w, true
}
func (b *gnomeB) minimize(id string) { _ = b.o.Call(fgIface+".Minimize", 0, id).Err }
func (b *gnomeB) restore(id string)  { _ = b.o.Call(fgIface+".Restore", 0, id).Err }

func gnomeExtDir() string {
	d := os.Getenv("XDG_DATA_HOME")
	if d == "" {
		home, _ := os.UserHomeDir()
		d = filepath.Join(home, ".local", "share")
	}
	return filepath.Join(d, "gnome-shell", "extensions", gnomeUUID)
}

// gnomeMajor — GNOME Shell versiyasi (45 dan boshlab kengaytmalar ES modul).
func gnomeMajor() int {
	out, _ := exec.Command("gnome-shell", "--version").Output()
	for _, f := range strings.Fields(string(out)) {
		if n, err := strconv.Atoi(strings.SplitN(f, ".", 2)[0]); err == nil {
			return n
		}
	}
	return 0
}

// gnomeWrite — kengaytma fayllarini yozadi. fresh — avval umuman yo'q edi.
func gnomeWrite() (fresh, ok bool) {
	v := gnomeMajor()
	if v < 42 {
		return false, false
	}
	dir := gnomeExtDir()
	_, err := os.Stat(filepath.Join(dir, "metadata.json"))
	fresh = err != nil
	src := "extension-esm.js"
	if v < 45 {
		src = "extension-legacy.js"
	}
	js, _ := gnomeFS.ReadFile("assets/gnome/" + src)
	meta, _ := gnomeFS.ReadFile("assets/gnome/metadata.json")
	meta = []byte(strings.Replace(string(meta), `"VER"`, `"`+strconv.Itoa(v)+`"`, 1))
	if os.MkdirAll(dir, 0o755) != nil || os.WriteFile(filepath.Join(dir, "extension.js"), js, 0o644) != nil || os.WriteFile(filepath.Join(dir, "metadata.json"), meta, 0o644) != nil {
		return false, false
	}
	return fresh, true
}

// gnomeEnable — kengaytmani yoqilganlar ro'yxatiga qo'shadi/olib tashlaydi (yangi kengaytma keyingi kirishda ishlaydi).
func gnomeEnable(on bool) bool {
	out, err := exec.Command("gsettings", "get", "org.gnome.shell", "enabled-extensions").Output()
	if err != nil {
		return false
	}
	var l []string
	for _, p := range strings.Split(strings.Trim(strings.TrimPrefix(strings.TrimSpace(string(out)), "@as"), " []"), ",") {
		if p = strings.Trim(strings.TrimSpace(p), "'\""); p != "" && p != gnomeUUID {
			l = append(l, "'"+p+"'")
		}
	}
	if on {
		l = append(l, "'"+gnomeUUID+"'")
	}
	v := "[" + strings.Join(l, ", ") + "]"
	if len(l) == 0 {
		v = "@as []"
	}
	return exec.Command("gsettings", "set", "org.gnome.shell", "enabled-extensions", v).Run() == nil
}

func gnomeAsked() string { return filepath.Join(filepath.Dir(statePath()), "gnome-asked") }

// gnomeOffer — bir marta so'raydi va kengaytmani o'rnatadi. Foydalanuvchi keyin o'chirsa, qayta yoqmaymiz.
func gnomeOffer() string {
	if _, err := os.Stat(gnomeExtDir()); err == nil {
		gnomeWrite() // GNOME yangilangan bo'lsa — versiyaga moslaymiz
		return Tr("gnome_relogin")
	}
	if _, err := os.Stat(gnomeAsked()); err == nil {
		return Tr("wayland")
	}
	yes := MessageBox("Timelatch", Tr("gnome_ask"), 0x04|0x20) == 6
	_ = os.WriteFile(gnomeAsked(), []byte("1"), 0o600)
	if !yes {
		return Tr("wayland")
	}
	if _, ok := gnomeWrite(); !ok || !gnomeEnable(true) {
		return Tr("wayland")
	}
	return Tr("gnome_relogin")
}

func gnomeRemove() {
	if _, err := os.Stat(gnomeExtDir()); err == nil {
		gnomeEnable(false)
		_ = os.RemoveAll(gnomeExtDir())
	}
}

// ---------- Bo'sh turish vaqti: ext-idle-notify-v1 ----------
var idleAfter uint32 = 60 // soniya: shundan keyin kompozitor "bo'sh" deb xabar beradi

var idleW struct {
	mu    sync.Mutex
	on    bool      // kuzatuv ishlayapti
	since time.Time // bo'sh turish boshlangan payt (nol — faol)
	tried time.Time
}

// wlIdle — necha soniyadan beri bo'sh. ok=false — bu yo'l ishlamaydi.
func wlIdle() (uint32, bool) {
	idleW.mu.Lock()
	defer idleW.mu.Unlock()
	if !idleW.on {
		if time.Since(idleW.tried) < 30*time.Second {
			return 0, false
		}
		idleW.tried = time.Now()
		ready := make(chan bool, 1)
		go idleWatch(ready)
		select {
		case idleW.on = <-ready:
		case <-time.After(2 * time.Second):
		}
		if !idleW.on {
			return 0, false
		}
	}
	if idleW.since.IsZero() {
		return 0, true
	}
	return idleAfter + uint32(time.Since(idleW.since).Seconds()), true
}

func wlMsg(obj uint32, op uint16, args ...any) []byte {
	b := make([]byte, 8)
	u32 := func(v uint32) { b = binary.NativeEndian.AppendUint32(b, v) }
	for _, a := range args {
		switch v := a.(type) {
		case uint32:
			u32(v)
		case string:
			u32(uint32(len(v) + 1))
			b = append(b, v...)
			b = append(b, make([]byte, 4-len(v)%4)...)
		}
	}
	binary.NativeEndian.PutUint32(b, obj)
	binary.NativeEndian.PutUint32(b[4:], uint32(len(b))<<16|uint32(op))
	return b
}

func idleWatch(ready chan<- bool) {
	done := func() { // uzildi: keyingi so'rovda qayta ulanadi
		select {
		case ready <- false:
		default:
		}
		idleW.mu.Lock()
		idleW.on, idleW.since = false, time.Time{}
		idleW.mu.Unlock()
	}
	p := os.Getenv("WAYLAND_DISPLAY")
	if p == "" {
		p = "wayland-0"
	}
	if !filepath.IsAbs(p) {
		p = filepath.Join(runtimeDir(), p)
	}
	c, err := net.DialTimeout("unix", p, time.Second)
	if err != nil {
		done()
		return
	}
	defer c.Close()
	// 1 wl_display, 2 wl_registry, 3 wl_callback, 4 wl_seat, 5 ext_idle_notifier_v1, 6 ext_idle_notification_v1, 7+ — ping yo'q
	_, _ = c.Write(append(wlMsg(1, 1, uint32(2)), wlMsg(1, 0, uint32(3))...))
	r := bufio.NewReader(c)
	var seat, idle uint32 // global nomlari (bog'lash sync'dan keyin: obyekt raqamlari ketma-ket bo'lishi shart)
	h := make([]byte, 8)
	for {
		if _, err := io.ReadFull(r, h); err != nil {
			done()
			return
		}
		obj, w := binary.NativeEndian.Uint32(h), binary.NativeEndian.Uint32(h[4:])
		op, n := w&0xffff, int(w>>16)-8
		if n < 0 {
			done()
			return
		}
		b := make([]byte, n)
		if _, err := io.ReadFull(r, b); err != nil {
			done()
			return
		}
		switch {
		case obj == 1 && op == 0: // xato
			done()
			return
		case obj == 2 && op == 0 && n >= 12: // global(name, interface, version)
			name, l := binary.NativeEndian.Uint32(b), int(binary.NativeEndian.Uint32(b[4:]))
			if l < 1 || 8+l > n {
				continue
			}
			switch i := string(b[8 : 8+l-1]); {
			case i == "wl_seat" && seat == 0:
				seat = name
			case i == "ext_idle_notifier_v1" && idle == 0:
				idle = name
			}
		case obj == 3 && op == 0: // sync tugadi: hamma global ma'lum
			if seat == 0 || idle == 0 {
				done()
				return
			}
			_, _ = c.Write(wlMsg(2, 0, seat, "wl_seat", uint32(1), uint32(4)))
			_, _ = c.Write(wlMsg(2, 0, idle, "ext_idle_notifier_v1", uint32(1), uint32(5)))
			_, _ = c.Write(wlMsg(5, 1, uint32(6), idleAfter*1000, uint32(4)))
			ready <- true
		case obj == 6:
			idleW.mu.Lock()
			if op == 0 {
				idleW.since = time.Now()
			} else {
				idleW.since = time.Time{}
			}
			idleW.mu.Unlock()
		}
	}
}
