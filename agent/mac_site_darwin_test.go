package main

import (
	"os"
	"os/exec"
	"strings"
	"testing"
	"time"
)

// Safari: oyna sarlavhasidan sayt nomi o'qiladi va ⌘W tabni yopadi (Accessibility ruxsati bo'lsa).
func TestMacSiteTab(t *testing.T) {
	if !trusted(false) {
		t.Skip("Accessibility ruxsati yo'q")
	}
	f := t.TempDir() + "/a.html"
	_ = os.WriteFile(f, []byte("<title>Shorts - YouTube</title><h1>sinov</h1>"), 0o644)
	_ = exec.Command("open", "-a", "Safari", f).Run()
	var fg Foreground
	ok := false
	for i := 0; i < 20 && !ok; i++ {
		time.Sleep(time.Second)
		fg, _ = GetForeground()
		s, is := SiteOf(fg.Title, nil)
		ok = fg.Exe == "safari.exe" && is && s.Key == "site:youtube"
	}
	if !ok {
		ps, _ := exec.Command("pgrep", "-lf", "Safari").CombinedOutput()
		front, _ := exec.Command("lsappinfo", "front").CombinedOutput()
		t.Fatalf("sayt aniqlanmadi: %+v\nfront: %s\n%s", fg, front, ps)
	}
	CloseTab()
	time.Sleep(2 * time.Second)
	if fg, _ = GetForeground(); strings.Contains(fg.Title, "YouTube") {
		t.Fatalf("tab yopilmadi: %+v", fg)
	}
	for _, p := range Processes()["safari.exe"] {
		_ = Kill(p)
	}
}

// Manzil qatori: kengaytmasiz ham aniq sayt bilinadi.
func TestMacBrowserURL(t *testing.T) {
	if !trusted(false) {
		t.Skip("Accessibility ruxsati yo'q")
	}
	_ = exec.Command("open", "-a", "Safari", "https://example.com/").Run()
	u := ""
	for i := 0; i < 20 && urlHost(u) != "example.com"; i++ {
		time.Sleep(time.Second)
		if fg, ok := GetForeground(); ok {
			u = readURL(fg)
		}
	}
	for _, p := range Processes()["safari.exe"] {
		_ = Kill(p)
	}
	if urlHost(u) != "example.com" {
		t.Fatalf("manzil o'qilmadi: %q", u)
	}
}
