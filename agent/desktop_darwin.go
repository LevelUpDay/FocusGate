// macOS: ilovalar ro'yxati, o'rnatish joyi, panelni ochish, o'chirish, avtoyangilanish.
package main

/*
#include <stdlib.h>
#include "mac_darwin.h"
*/
import "C"

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"fyne.io/systray"
)

type macApp struct {
	bundle, name, cat string
	bg                bool
}

var (
	infoMu    sync.Mutex
	infoCache = map[string]macApp{}
)

func appInfo(path string) macApp {
	infoMu.Lock()
	defer infoMu.Unlock()
	if a, ok := infoCache[path]; ok {
		return a
	}
	var a macApp
	withC(path, func(c *C.char) {
		if f := strings.Split(goStr(C.fgAppInfo(c)), "\t"); len(f) == 4 {
			a = macApp{f[0], f[1], f[2], f[3] == "1"}
		}
	})
	infoCache[path] = a
	return a
}

// catOfMac — LSApplicationCategoryType → FocusGate kategoriyasi
func catOfMac(c string) string {
	c = strings.TrimPrefix(c, "public.app-category.")
	switch {
	case strings.HasSuffix(c, "games"):
		return "games"
	case c == "social-networking":
		return "social"
	case c == "education" || c == "reference":
		return "study"
	case c == "entertainment" || c == "music" || c == "video" || c == "sports":
		return "fun"
	case c == "productivity" || c == "business" || c == "developer-tools" || c == "graphics-design" || c == "finance":
		return "work"
	}
	return ""
}

// ScanApps — /Applications, ~/Applications va macOS bilan kelgan ilovalar.
func ScanApps() []InstalledApp {
	home, _ := os.UserHomeDir()
	paths := []string{"/Applications/Safari.app", "/System/Cryptexes/App/System/Applications/Safari.app"}
	for _, d := range []string{"/Applications", "/Applications/*", filepath.Join(home, "Applications"), filepath.Join(home, "Applications", "*"), "/System/Applications"} {
		m, _ := filepath.Glob(filepath.Join(d, "*.app"))
		paths = append(paths, m...)
	}
	var list []InstalledApp
	cats, seen := map[string]string{}, map[string]bool{}
	for _, p := range paths {
		if strings.Contains(strings.TrimSuffix(p, ".app"), ".app/") {
			continue // ilova ichidagi yordamchi
		}
		a := appInfo(p)
		id := macID(a.bundle, p)
		if a.bundle == "" || a.bg || id == "" || seen[id] || Protected[id] || junk.MatchString(id) || junkName.MatchString(a.name) {
			continue
		}
		seen[id] = true
		cat := AutoCat(id, "")
		if c := catOfMac(a.cat); cat == "other" && c != "" {
			cat = c
		}
		icon := ""
		withC(p, func(c *C.char) { icon = goStr(C.fgIcon(c)) })
		if icon != "" {
			icon = "data:image/png;base64," + icon
		}
		list = append(list, InstalledApp{Exe: id, Name: a.name, Cat: cat, Icon: icon})
		cats[id] = cat
	}
	sort.Slice(list, func(i, j int) bool { return strings.ToLower(list[i].Name) < strings.ToLower(list[j].Name) })
	st.mu.Lock()
	st.AppCats = cats
	st.mu.Unlock()
	return list
}

// ---------- O'rnatish joyi ----------
func installDir() string {
	home, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	return filepath.Join(home, "Applications", "FocusGate.app")
}

func installedPath() string { return filepath.Join(installDir(), "Contents", "MacOS", "FocusGate") }

// bundleOf — ".../FocusGate.app/Contents/MacOS/FocusGate" → ".../FocusGate.app"
func bundleOf(exe string) string { return filepath.Dir(filepath.Dir(filepath.Dir(exe))) }

// installFile — butun .app papkasini ko'chiradi (imzo papkaning hammasiga tegishli).
func installFile(src, dst string) error { return swapApp(bundleOf(src), bundleOf(dst)) }

func swapApp(from, to string) error {
	tmp, old := to+".new", to+".old"
	_ = os.RemoveAll(tmp)
	_ = os.RemoveAll(old)
	if err := exec.Command("/usr/bin/ditto", from, tmp).Run(); err != nil {
		_ = os.RemoveAll(tmp)
		return err
	}
	if err := os.Rename(to, old); err != nil && !os.IsNotExist(err) {
		_ = os.RemoveAll(tmp)
		return err
	}
	if err := os.Rename(tmp, to); err != nil {
		_ = os.Rename(old, to) // eski nusxa joyiga qaytadi
		return err
	}
	// Yuklab olingan nusxadagi "karantin" belgisi: foydalanuvchi dasturni ochishga o'zi ruxsat berdi, o'rnatilgani qayta so'ramasin
	_ = exec.Command("/usr/bin/xattr", "-dr", "com.apple.quarantine", to).Run()
	return os.RemoveAll(old)
}

// launch — "open" orqali: shunda ruxsatlar Terminal'ga emas, FocusGate'ning o'ziga beriladi.
func launch(exe string, args ...string) error {
	return exec.Command("/usr/bin/open", append([]string{"-n", bundleOf(exe), "--args"}, args...)...).Run()
}

func cleanupOld() {
	_ = os.RemoveAll(installDir() + ".new")
	_ = os.RemoveAll(installDir() + ".old")
}

// ---------- Panel, menyu, o'chirish ----------
func openPair(code string) { openURL(PairURL(code)) }

//export goReopen
func goReopen() { go openApp("") }

func setTrayTitle() {} // menyu qatorida faqat belgi (yozuv joy egallaydi)

// platformMenu — Accessibility ruxsati (kerak bo'lsa) va dasturni o'chirish.
func platformMenu() {
	ax := systray.AddMenuItem(Tr("mac_ax_menu"), "")
	un := systray.AddMenuItem(Tr("uninst_menu"), "")
	if trusted(false) {
		ax.Hide()
	}
	go func() {
		t := time.NewTicker(5 * time.Second)
		for {
			select {
			case <-ax.ClickedCh:
				askTrust()
			case <-un.ClickedCh:
				_ = launch(exePath, "--uninstall")
			case <-t.C:
				if trusted(false) {
					ax.Hide()
				} else {
					ax.Show()
				}
			}
		}
	}()
}

func ensureDesktop() {
	C.fgSetup()
	for _, a := range os.Args[1:] {
		if a == "--first-run" || a == "--updated" {
			askTrust()
			return
		}
	}
}

func uninstall() {
	s := LoadState()
	SetLang(s.Config.Lang)
	if s.Config.Strict && FocusBusy(&s.Config, time.Now()) {
		MessageBox("Timelatch", Tr("strict_uninst"), 0x30)
		return
	}
	if MessageBox("Timelatch", Tr("uninst_confirm"), 0x04|0x20) != 6 {
		return
	}
	killOthers()
	adsStop()
	_ = SetAutostart(false, "")
	_ = exec.Command("/usr/bin/tccutil", "reset", "Accessibility", bundleID).Run()
	_ = os.RemoveAll(filepath.Dir(statePath()))
	_ = os.RemoveAll(installDir())
	MessageBox("Timelatch", Tr("uninst_done"), 0x40)
}

// CheckUpdate — yangi versiyani yuklab, sha256 va imzo butunligini tekshirib, .app ni almashtiradi.
func CheckUpdate() bool {
	if filepath.Clean(exePath) != filepath.Clean(installedPath()) {
		return false
	}
	c := &http.Client{Timeout: 90 * time.Second}
	res, err := c.Get(AppURL + "downloads/version.json?t=" + strconv.FormatInt(time.Now().Unix(), 10))
	if err != nil {
		return false
	}
	var u struct {
		Mac struct{ Version, SHA256, URL string } `json:"mac"`
	}
	err = json.NewDecoder(io.LimitReader(res.Body, 1<<16)).Decode(&u)
	res.Body.Close()
	if err != nil || !newer(u.Mac.Version, Version) || len(u.Mac.SHA256) != 64 || u.Mac.URL == "" {
		return false
	}
	res, err = c.Get(u.Mac.URL + "?v=" + u.Mac.Version)
	if err != nil {
		return false
	}
	defer res.Body.Close()
	dir, err := os.MkdirTemp("", "focusgate")
	if res.StatusCode != 200 || err != nil {
		return false
	}
	defer os.RemoveAll(dir)
	zip := filepath.Join(dir, "a.zip")
	f, err := os.Create(zip)
	if err != nil {
		return false
	}
	h := sha256.New()
	_, err = io.Copy(io.MultiWriter(f, h), io.LimitReader(res.Body, 64<<20))
	f.Close()
	if err != nil || !strings.EqualFold(hex.EncodeToString(h.Sum(nil)), u.Mac.SHA256) {
		return false
	}
	app := filepath.Join(dir, "FocusGate.app")
	if exec.Command("/usr/bin/ditto", "-x", "-k", zip, dir).Run() != nil ||
		exec.Command("/usr/bin/codesign", "--verify", "--strict", app).Run() != nil || swapApp(app, installDir()) != nil {
		return false
	}
	_ = st.Save()
	if lockFile != nil {
		lockFile.Close()
	}
	return launch(exePath, "--background", "--updated") == nil
}

func debGone() bool { return false }
