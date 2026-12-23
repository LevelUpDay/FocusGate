package main

import (
	"os"
	"os/exec"
	"runtime/debug"
	"strings"
	"testing"
)

// Haqiqiy yiqilish: bola jarayon panic beradi, keyingi ishga tushishda matn o'qiladi
func TestCrashReport(t *testing.T) {
	if os.Getenv("FG_CRASH") == "1" {
		watchCrash()
		done := make(chan int)
		go func() { var m map[string]int; m["x"] = 1 }()
		<-done
	}
	dir := t.TempDir()
	t.Cleanup(func() { _ = debug.SetCrashOutput(nil, debug.CrashOptions{}) }) // Windows: ochiq fayl papkani o'chirishga qo'ymaydi
	env := []string{"XDG_CONFIG_HOME=" + dir, "HOME=" + dir, "AppData=" + dir}
	c := exec.Command(os.Args[0], "-test.run=TestCrashReport")
	c.Env = append(append(os.Environ(), env...), "FG_CRASH=1")
	if c.Run() == nil {
		t.Fatal("yiqilishi kerak edi")
	}
	for _, e := range env {
		k, v, _ := strings.Cut(e, "=")
		t.Setenv(k, v)
	}
	r := watchCrash()
	if r == nil || !strings.Contains(r.Msg, "nil map") || !strings.Contains(r.Stack, "TestCrashReport") {
		t.Fatalf("xato o'qilmadi: %+v", r)
	}
	if watchCrash() != nil {
		t.Fatal("xato ikki marta yuboriladi")
	}
	if parseCrash("oddiy matn") != nil {
		t.Fatal("xato yo'q edi")
	}
}
