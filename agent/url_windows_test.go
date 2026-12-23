//go:build windows

package main

import (
	"os"
	"os/exec"
	"testing"
	"time"
)

// Haqiqiy brauzer manzil qatorini o'qish (CI: FOCUSGATE_BROWSER=msedge.exe / chrome.exe yo'li).
func TestBrowserURL(t *testing.T) {
	b := os.Getenv("FOCUSGATE_BROWSER")
	if b == "" {
		t.Skip("FOCUSGATE_BROWSER yo'q")
	}
	cmd := exec.Command(b, "--no-first-run", "--no-default-browser-check", "--user-data-dir="+t.TempDir(), "https://example.com/")
	if os.Getenv("FOCUSGATE_FF") != "" {
		cmd = exec.Command(b, "-no-remote", "-profile", t.TempDir(), "https://example.com/")
	}
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	defer func() { _ = exec.Command("taskkill", "/T", "/F", "/PID", itoa(cmd.Process.Pid)).Run() }()
	u, fg := "", Foreground{}
	for i := 0; i < 30 && urlHost(u) != "example.com"; i++ {
		time.Sleep(time.Second)
		fg, _ = GetForeground()
		if Browsers[fg.Exe] {
			u = readURL(fg)
		}
	}
	t0 := time.Now()
	for i := 0; i < 20; i++ {
		_ = readURL(fg)
	}
	t.Logf("%s: %q, o'rtacha %v", fg.Exe, u, time.Since(t0)/20)
	if urlHost(u) != "example.com" {
		t.Fatalf("manzil o'qilmadi: %q (%+v)", u, fg)
	}
}
