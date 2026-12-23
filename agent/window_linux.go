//go:build linux

// Linux oynasi: GTK + WebKitGTK (tizim kutubxonalari ishga tushganda yuklanadi, dastur cgo'siz yig'iladi).
package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"unsafe"

	"github.com/ebitengine/purego"
)

func allowForeground() {}

func cstring(p uintptr) string {
	if p == 0 {
		return ""
	}
	base := *(*unsafe.Pointer)(unsafe.Pointer(&p))
	n := 0
	for *(*byte)(unsafe.Add(base, n)) != 0 {
		n++
	}
	return string(unsafe.Slice((*byte)(base), n))
}

func openBrowserApp() {
	if b := findBrowser(); b != "" {
		if cmd := exec.Command(b, "--app="+AppURL); cmd.Start() == nil {
			go func() { _ = cmd.Wait() }()
			return
		}
	}
	openURL(AppURL)
}

var webkitLibs = [][2]string{{"libwebkit2gtk-4.1.so.0", "libjavascriptcoregtk-4.1.so.0"}, {"libwebkit2gtk-4.0.so.37", "libjavascriptcoregtk-4.0.so.18"}}

// windowSupported — kutubxona borligini faylidan bilamiz (agent jarayoniga yuklab o'tirmaymiz).
func windowSupported() bool {
	if os.Getenv("DISPLAY") == "" && os.Getenv("WAYLAND_DISPLAY") == "" {
		return false
	}
	for _, d := range []string{"/usr/lib/" + map[string]string{"amd64": "x86_64", "arm64": "aarch64"}[runtime.GOARCH] + "-linux-gnu", "/usr/lib64", "/usr/lib", "/lib64"} {
		for _, l := range webkitLibs {
			if _, err := os.Stat(filepath.Join(d, l[0])); err == nil {
				return true
			}
		}
	}
	return false
}

func downloadsDir() string {
	if out, err := exec.Command("xdg-user-dir", "DOWNLOAD").Output(); err == nil {
		if p := strings.TrimSpace(string(out)); filepath.IsAbs(p) {
			return p
		}
	}
	home, _ := os.UserHomeDir()
	return filepath.Join(home, "Downloads")
}

func runWindow() {
	runtime.LockOSThread()
	// Ba'zi NVIDIA drayverlarida WebKit oynasi bo'sh qoladi — shu usul o'chiriladi
	if os.Getenv("WEBKIT_DISABLE_DMABUF_RENDERER") == "" {
		_ = os.Setenv("WEBKIT_DISABLE_DMABUF_RENDERER", "1")
	}
	open := func(n string) uintptr { h, _ := purego.Dlopen(n, purego.RTLD_NOW|purego.RTLD_GLOBAL); return h }
	gtk, gobj, glib := open("libgtk-3.so.0"), open("libgobject-2.0.so.0"), open("libglib-2.0.so.0")
	var wk, jsc uintptr
	for _, l := range webkitLibs {
		if wk = open(l[0]); wk != 0 {
			jsc = open(l[1])
			break
		}
	}
	if gtk == 0 || gobj == 0 || glib == 0 || wk == 0 || jsc == 0 {
		os.Exit(3)
	}
	var (
		setPrg      func(string)
		gtkInit     func(uintptr, uintptr) bool
		winNew      func(int32) uintptr
		setTitle    func(uintptr, string)
		setSize     func(uintptr, int32, int32)
		setIcon     func(string, uintptr) bool
		add         func(uintptr, uintptr)
		showAll     func(uintptr)
		present     func(uintptr)
		gtkMain     func()
		mainQuit    func()
		connect     func(uintptr, string, uintptr, uintptr, uintptr, int32) uint64
		idleAdd     func(uintptr, uintptr) uint32
		gfree       func(uintptr)
		dmNew       func(string, string, string, string, uintptr) uintptr
		ctxNew      func(uintptr) uintptr
		viewCtx     func(uintptr) uintptr
		getUCM      func(uintptr) uintptr
		regHandler  func(uintptr, string) bool
		scriptNew   func(string, int32, int32, uintptr, uintptr) uintptr
		addScript   func(uintptr, uintptr)
		loadURI     func(uintptr, string)
		loadAlt     func(uintptr, string, string, uintptr)
		runJS       func(uintptr, string, uintptr, uintptr, uintptr)
		resValue    func(uintptr) uintptr
		valueStr    func(uintptr) uintptr
		getSettings func(uintptr) uintptr
		devTools    func(uintptr, bool)
	)
	for _, f := range []struct {
		p any
		h uintptr
		n string
	}{
		{&setPrg, glib, "g_set_prgname"}, {&gtkInit, gtk, "gtk_init_check"}, {&winNew, gtk, "gtk_window_new"}, {&setTitle, gtk, "gtk_window_set_title"},
		{&setSize, gtk, "gtk_window_set_default_size"}, {&setIcon, gtk, "gtk_window_set_default_icon_from_file"}, {&add, gtk, "gtk_container_add"},
		{&showAll, gtk, "gtk_widget_show_all"}, {&present, gtk, "gtk_window_present"}, {&gtkMain, gtk, "gtk_main"}, {&mainQuit, gtk, "gtk_main_quit"},
		{&connect, gobj, "g_signal_connect_data"}, {&idleAdd, glib, "g_idle_add"}, {&gfree, glib, "g_free"},
		{&dmNew, wk, "webkit_website_data_manager_new"}, {&ctxNew, wk, "webkit_web_context_new_with_website_data_manager"},
		{&viewCtx, wk, "webkit_web_view_new_with_context"}, {&getUCM, wk, "webkit_web_view_get_user_content_manager"},
		{&regHandler, wk, "webkit_user_content_manager_register_script_message_handler"}, {&scriptNew, wk, "webkit_user_script_new"},
		{&addScript, wk, "webkit_user_content_manager_add_script"}, {&loadURI, wk, "webkit_web_view_load_uri"},
		{&loadAlt, wk, "webkit_web_view_load_alternate_html"}, {&runJS, wk, "webkit_web_view_run_javascript"},
		{&resValue, wk, "webkit_javascript_result_get_js_value"}, {&valueStr, jsc, "jsc_value_to_string"},
		{&getSettings, wk, "webkit_web_view_get_settings"}, {&devTools, wk, "webkit_settings_set_enable_developer_extras"},
	} {
		purego.RegisterLibFunc(f.p, f.h, f.n)
	}
	setPrg("focusgate") // .desktop fayldagi StartupWMClass bilan bir xil: panelda o'z belgisi chiqadi
	if !gtkInit(0, 0) {
		os.Exit(3)
	}
	home, _ := os.UserHomeDir()
	data := filepath.Join(home, ".local", "share", "focusgate-web")
	cache, err := os.UserCacheDir()
	if err != nil {
		cache = data
	}
	_ = os.MkdirAll(data, 0o700)
	setIcon(appIconPath(), 0)
	win := winNew(0)
	setTitle(win, "Timelatch")
	setSize(win, 1180, 800)
	view := viewCtx(ctxNew(dmNew("base-data-directory", data, "base-cache-directory", filepath.Join(cache, "focusgate"), 0)))
	devTools(getSettings(view), os.Getenv("FOCUSGATE_DEV") != "")
	ucm := getUCM(view)
	str := func(p uintptr) string {
		if p == 0 {
			return ""
		}
		s := cstring(p)
		gfree(p)
		return s
	}
	connect(ucm, "script-message-received::fg", purego.NewCallback(func(_, res, _ uintptr) uintptr {
		if s := str(valueStr(resValue(res))); strings.HasPrefix(s, "{") {
			childOut(s)
		}
		return 0
	}), 0, 0, 0)
	regHandler(ucm, "fg")
	addScript(ucm, scriptNew(deskInit("webkit.messageHandlers.fg.postMessage(JSON.stringify(o))"), 1, 0, 0, 0))
	connect(view, "load-failed", purego.NewCallback(func(_, _, uri, _, _ uintptr) uintptr {
		if strings.HasPrefix(cstring(uri), AppURL) {
			loadAlt(view, offlineHTML(), "about:blank", 0)
			return 1
		}
		return 0
	}), 0, 0, 0)
	connect(win, "destroy", purego.NewCallback(func(_, _ uintptr) uintptr { mainQuit(); return 0 }), 0, 0, 0)
	add(win, view)
	loadURI(view, deskURL)
	showAll(win)
	present(win)
	childOut(`{"t":"_ready"}`)
	var mu sync.Mutex
	var q []func()
	idle := purego.NewCallback(func(uintptr) uintptr {
		mu.Lock()
		fs := q
		q = nil
		mu.Unlock()
		for _, f := range fs {
			f()
		}
		return 0
	})
	run := func(f func()) { mu.Lock(); q = append(q, f); mu.Unlock(); idleAdd(idle, 0) }
	go childIn(func(c childCmd) {
		run(func() {
			switch c.T {
			case "show":
				present(win)
			case "eval":
				runJS(view, c.JS, 0, 0, 0)
			}
		})
	}, func() { run(mainQuit) })
	gtkMain()
	os.Exit(0)
}
