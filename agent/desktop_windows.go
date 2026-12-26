//go:build windows

// FocusGate ilovasi kompyuterda: Telegram kabi alohida oyna, Ish stoli va Start menyusidagi yorliq,
// "Dasturlar va xususiyatlar" dagi yozuv (o'chirish bilan). FocusGate shu bitta o'rnatuvchi bilan birga o'rnatiladi.
package main

import (
	_ "embed"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"golang.org/x/sys/windows/registry"
)

//go:embed assets/focusgate.ico
var appICO []byte

const uninstKey = `Software\Microsoft\Windows\CurrentVersion\Uninstall\FocusGate`

func installDir() string { return filepath.Dir(installedPath()) }

func appIconPath() string {
	p := filepath.Join(installDir(), "FocusGate.ico")
	if b, err := os.ReadFile(p); err != nil || len(b) != len(appICO) {
		_ = os.MkdirAll(filepath.Dir(p), 0o755)
		_ = os.WriteFile(p, appICO, 0o644)
	}
	return p
}

// findBrowser — ilova oynasi uchun Chrome (foydalanuvchi akkaunti odatda shu yerda), bo'lmasa Edge (Windows'da doim bor).
func findBrowser() string {
	var c []string
	for _, env := range []string{"PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA"} {
		if b := os.Getenv(env); b != "" {
			c = append(c, filepath.Join(b, `Google\Chrome\Application\chrome.exe`))
		}
	}
	for _, env := range []string{"PROGRAMFILES(X86)", "PROGRAMFILES"} {
		if b := os.Getenv(env); b != "" {
			c = append(c, filepath.Join(b, `Microsoft\Edge\Application\msedge.exe`))
		}
	}
	for _, p := range c {
		if fi, err := os.Stat(p); err == nil && !fi.IsDir() {
			return p
		}
	}
	return ""
}

func openPair(code string) { openURL(PairURL(code)) }

// shortcut — .lnk yaratadi (WScript.Shell orqali).
func shortcut(lnk, target, args, icon, desc string) error {
	q := func(s string) string { return "'" + strings.ReplaceAll(s, "'", "''") + "'" }
	ps := `$s=(New-Object -ComObject WScript.Shell).CreateShortcut(` + q(lnk) + `);$s.TargetPath=` + q(target) +
		`;$s.Arguments=` + q(args) + `;$s.IconLocation=` + q(icon+",0") + `;$s.Description=` + q(desc) +
		`;$s.WorkingDirectory=` + q(filepath.Dir(target)) + `;$s.Save()`
	cmd := exec.Command("powershell.exe", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", ps)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	return cmd.Run()
}

func desktopDir() string {
	if k, err := registry.OpenKey(registry.CURRENT_USER, `Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders`, registry.QUERY_VALUE); err == nil {
		defer k.Close()
		if v, _, err := k.GetStringValue("Desktop"); err == nil && v != "" {
			if e, err := registry.ExpandString(v); err == nil && e != "" {
				return e
			}
		}
	}
	return filepath.Join(os.Getenv("USERPROFILE"), "Desktop")
}
func startMenuDir() string {
	return filepath.Join(os.Getenv("APPDATA"), `Microsoft\Windows\Start Menu\Programs`)
}
func shortcutPaths() []string {
	return []string{filepath.Join(startMenuDir(), "Timelatch.lnk"), filepath.Join(desktopDir(), "Timelatch.lnk")}
}

// ensureDesktop — yorliqlar va "Dasturlar" yozuvi. Ish stolidagi yorliq faqat bir marta yaratiladi
// (foydalanuvchi o'chirib tashlasa, qaytib chiqmaydi); Start menyusidagisi doim tiklanadi.
func ensureDesktop() {
	exe := installedPath()
	if !strings.EqualFold(filepath.Clean(exePath), filepath.Clean(exe)) {
		return // faqat o'rnatilgan nusxa
	}
	icon := appIconPath()
	marker := filepath.Join(installDir(), "shortcuts.v1")
	paths := shortcutPaths()
	for _, lnk := range paths { // 0.12.0 gacha nomi FocusGate edi: yorliq joyida qoladi, faqat nomi o'zgaradi
		old := filepath.Join(filepath.Dir(lnk), "FocusGate.lnk")
		if _, err := os.Stat(old); err != nil {
			continue
		}
		if _, err := os.Stat(lnk); err == nil || os.Rename(old, lnk) != nil {
			_ = os.Remove(old)
		}
	}
	for i, lnk := range paths {
		if i == 1 {
			if _, err := os.Stat(marker); err == nil {
				continue
			}
		} else if _, err := os.Stat(lnk); err == nil {
			continue
		}
		_ = shortcut(lnk, exe, "--app", icon, "Timelatch")
	}
	_ = os.WriteFile(marker, []byte(Version), 0o644)
	registerUninstall(exe, icon)
}

func registerUninstall(exe, icon string) {
	k, _, err := registry.CreateKey(registry.CURRENT_USER, uninstKey, registry.SET_VALUE)
	if err != nil {
		return
	}
	defer k.Close()
	_ = k.SetStringValue("DisplayName", "Timelatch")
	_ = k.SetStringValue("DisplayVersion", Version)
	_ = k.SetStringValue("Publisher", "Timelatch")
	_ = k.SetStringValue("DisplayIcon", icon)
	_ = k.SetStringValue("URLInfoAbout", AppURL)
	_ = k.SetStringValue("InstallLocation", filepath.Dir(exe))
	_ = k.SetStringValue("UninstallString", `"`+exe+`" --uninstall`)
	_ = k.SetDWordValue("NoModify", 1)
	_ = k.SetDWordValue("NoRepair", 1)
	if fi, err := os.Stat(exe); err == nil {
		_ = k.SetDWordValue("EstimatedSize", uint32(fi.Size()/1024))
	}
}

// uninstall — "Dasturlar va xususiyatlar" → O'chirish. Qat'iy rejimdagi fokus paytida o'chirib bo'lmaydi.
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
	for _, p := range shortcutPaths() {
		_ = os.Remove(p)
		_ = os.Remove(filepath.Join(filepath.Dir(p), "FocusGate.lnk"))
	}
	_ = registry.DeleteKey(registry.CURRENT_USER, uninstKey)
	_ = os.RemoveAll(filepath.Dir(statePath()))
	_ = os.RemoveAll(filepath.Dir(webDataDir()))
	// O'zini o'chirish: jarayon tugagach papka o'chiriladi
	dir := installDir()
	cmd := exec.Command("cmd.exe", "/C", "ping -n 3 127.0.0.1 >nul & rmdir /S /Q \""+dir+"\"")
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	_ = cmd.Start()
	MessageBox("Timelatch", Tr("uninst_done"), 0x40)
}

func debGone() bool { return false }
