package main

import (
	"os/exec"
	"strings"
	"testing"
	"time"
)

func TestMacID(t *testing.T) {
	for _, c := range [][3]string{{"com.google.Chrome", "/Applications/Google Chrome.app", "chrome.exe"}, {"com.apple.TextEdit", "/System/Applications/TextEdit.app", "textedit.exe"},
		{"x.y", "/Applications/Some Game.app", "some-game.exe"}, {bundleID, "/x/FocusGate.app", "focusgate.exe"}, {"", "", ""}} {
		if g := macID(c[0], c[1]); g != c[2] {
			t.Errorf("macID(%q,%q)=%q, kerak %q", c[0], c[1], g, c[2])
		}
	}
}

func TestMacScan(t *testing.T) {
	st = &State{}
	list := ScanApps()
	icons, safari := 0, false
	for _, a := range list {
		if strings.HasPrefix(a.Icon, "data:image/png;base64,iVBOR") {
			icons++
		}
		safari = safari || a.Exe == "safari.exe"
	}
	t.Logf("%d ilova, %d ikonka, idle=%d, ekranda=%v, ruxsat=%v", len(list), icons, IdleSeconds(), activeSession(), trusted(false))
	if len(list) < 10 || icons != len(list) || !safari {
		t.Fatalf("ilovalar ro'yxati to'liq emas: %d/%d safari=%v", icons, len(list), safari)
	}
}

func TestMacProcesses(t *testing.T) {
	_ = exec.Command("open", "-a", "TextEdit").Run()
	time.Sleep(4 * time.Second)
	p := Processes()["textedit.exe"]
	if len(p) != 1 {
		t.Fatalf("TextEdit topilmadi: %v", Processes())
	}
	if !strings.HasSuffix(processPath(p[0]), "TextEdit.app") {
		t.Fatal(processPath(p[0]))
	}
	_ = Kill(p[0])
	time.Sleep(3 * time.Second)
	if exec.Command("pgrep", "-x", "TextEdit").Run() == nil {
		t.Fatal("TextEdit yopilmadi")
	}
}
