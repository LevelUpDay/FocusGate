//go:build windows

package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"testing"
	"time"
	"unsafe"
)

// Haqiqiy brauzer manzil qatorini o'qish (CI: FOCUSGATE_BROWSER=msedge.exe / chrome.exe yo'li).
func TestBrowserURL(t *testing.T) {
	b := os.Getenv("FOCUSGATE_BROWSER")
	if b == "" {
		t.Skip("FOCUSGATE_BROWSER yo'q")
	}
	cmd := exec.Command(b, "--no-first-run", "--no-default-browser-check", "--user-data-dir="+t.TempDir(), "https://example.com/")
	if os.Getenv("FOCUSGATE_FF") != "" {
		d, _ := os.MkdirTemp("", "ff") // brauzer yopilayotganda fayllari band bo'ladi: t.TempDir bunga chidamaydi
		// birinchi ochilishdagi tanishuv oynasi butun asboblar panelini to'sib qo'yadi
		_ = os.WriteFile(filepath.Join(d, "user.js"), []byte(`user_pref("browser.preonboarding.enabled", false);
user_pref("browser.aboutwelcome.enabled", false);
user_pref("termsofuse.bypassNotification", true);
user_pref("datareporting.policy.dataSubmissionPolicyBypassNotification", true);
`), 0o600)
		cmd = exec.Command(b, "-no-remote", "-profile", d, "https://example.com/")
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
		uiaDump(t, fg.HWND)
		t.Fatalf("manzil o'qilmadi: %q (%+v)", u, fg)
	}
}

// uiaDump — manzil qatori topilmasa: oyna tuzilishi (sababini ko'rish uchun).
func uiaDump(t *testing.T, h uintptr) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	au, w := uiaNew()
	var root *comObj
	if w == nil || au.call(6, h, uintptr(unsafe.Pointer(&root))) != 0 || root == nil {
		t.Log("UIA yo'q")
		return
	}
	n := 0
	var walk func(el *comObj, d int)
	walk = func(el *comObj, d int) {
		var c *comObj
		w.call(4, uintptr(unsafe.Pointer(el)), uintptr(unsafe.Pointer(&c)))
		for c != nil && n < 260 {
			n++
			_, ct, _ := c.prop(uiaControlType)
			_, _, name := c.prop(30005)
			vt, _, val := c.prop(uiaValue)
			if name != "" || ct&0xffffffff != 50009 {
				t.Logf("%*s%d %q %d=%q", d*2, "", ct&0xffffffff, name, vt, val)
			}
			if ct&0xffffffff != ctDocument && d < 12 {
				walk(c, d+1)
			}
			var next *comObj
			w.call(6, uintptr(unsafe.Pointer(c)), uintptr(unsafe.Pointer(&next)))
			c = next
		}
	}
	walk(root, 0)
}
