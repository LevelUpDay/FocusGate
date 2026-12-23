// Linux: FocusGate ilovasi menyuda (.desktop), alohida oynada ochish, o'chirish, faol sessiya.
package main

import (
	_ "embed"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

//go:embed assets/focusgate.png
var appPNG []byte

func appIconPath() string {
	p := filepath.Join(installDir(), "focusgate.png")
	if b, err := os.ReadFile(p); err != nil || len(b) != len(appPNG) {
		_ = os.MkdirAll(filepath.Dir(p), 0o755)
		_ = os.WriteFile(p, appPNG, 0o644)
	}
	return p
}

// findBrowser — ilova oynasi (--app) uchun Chromium oilasidagi brauzer; bo'lmasa "" (oddiy brauzer tabida ochiladi).
func findBrowser() string {
	for _, b := range []string{"google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "brave-browser", "microsoft-edge", "vivaldi"} {
		if p, err := exec.LookPath(b); err == nil {
			return p
		}
	}
	return ""
}

func openPair(code string) { openURL(PairURL(code)) }

func openApp(hash string) {
	u := AppURL + "?src=desktop" + hash
	if b := findBrowser(); b != "" {
		if cmd := exec.Command(b, "--app="+u); cmd.Start() == nil {
			go func() { _ = cmd.Wait() }()
			return
		}
	}
	openURL(u)
}

func menuFile() string {
	home, _ := os.UserHomeDir()
	return filepath.Join(home, ".local", "share", "applications", "focusgate.desktop")
}

// ensureDesktop — dasturlar menyusida "FocusGate" (ilovani ochadi; o'ng tugma — FocusGate'ni o'chirish).
func ensureDesktop() {
	exe := installedPath()
	if filepath.Clean(exePath) != filepath.Clean(exe) {
		return // faqat o'rnatilgan nusxa
	}
	icon := appIconPath()
	body := "[Desktop Entry]\nType=Application\nName=FocusGate\nComment=App and site blocker\n" +
		"Exec=\"" + exe + "\" --app\nIcon=" + icon + "\nTerminal=false\nCategories=Utility;\nStartupWMClass=focusgate\n" +
		"Actions=uninstall;\n\n[Desktop Action uninstall]\nName=" + Tr("uninst_menu") + "\nExec=\"" + exe + "\" --uninstall\n"
	f := menuFile()
	if b, err := os.ReadFile(f); err == nil && string(b) == body {
		return
	}
	_ = os.MkdirAll(filepath.Dir(f), 0o755)
	_ = os.WriteFile(f, []byte(body), 0o644)
	if p, err := exec.LookPath("update-desktop-database"); err == nil {
		_ = exec.Command(p, filepath.Dir(f)).Start()
	}
}

func uninstall() {
	s := LoadState()
	SetLang(s.Config.Lang)
	if s.Config.Strict && FocusBusy(&s.Config, time.Now()) {
		MessageBox("FocusGate", Tr("strict_uninst"), 0x30)
		return
	}
	if MessageBox("FocusGate", Tr("uninst_confirm"), 0x04|0x20) != 6 {
		return
	}
	killOthers()
	_ = SetAutostart(false, "")
	_ = os.Remove(menuFile())
	gnomeRemove()
	_ = os.RemoveAll(filepath.Dir(statePath()))
	_ = os.RemoveAll(installDir()) // Linux'da ishlab turgan faylni ham o'chirish mumkin
	MessageBox("FocusGate", Tr("uninst_done"), 0x40)
}

// activeSession — bu foydalanuvchi hozir ekranda (loginctl: faol sessiya). Aniqlab bo'lmasa — ha.
func activeSession() bool {
	p, err := exec.LookPath("loginctl")
	if err != nil {
		return true
	}
	out, err := exec.Command(p, "show-user", os.Getenv("USER"), "-p", "State", "--value").Output()
	if err != nil {
		return true
	}
	s := strings.TrimSpace(string(out))
	return s == "" || s == "active"
}

// platformNote — Wayland'da faol oynani bilish yo'li topilmasa, foydalanuvchiga aytamiz (GNOME'da kengaytma taklif qilamiz).
func platformNote() string {
	if !isWayland() {
		return ""
	}
	for i := 0; i < 3; i++ { // kirish paytida grafik muhit hali tayyor bo'lmasligi mumkin
		if wlWorks() {
			return ""
		}
		time.Sleep(7 * time.Second)
	}
	if desktopHas("gnome") {
		return gnomeOffer()
	}
	return Tr("wayland")
}
