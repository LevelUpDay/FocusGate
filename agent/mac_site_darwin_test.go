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
		t.Fatalf("sayt aniqlanmadi: %+v", fg)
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
