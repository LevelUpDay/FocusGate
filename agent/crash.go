package main

import (
	"os"
	"path/filepath"
	"runtime/debug"
	"strings"
)

// Crash — dastur oldingi safar yiqilgan bo'lsa, xato matni. Keyingi sinxronlashda serverga yuboriladi.
type Crash struct {
	Msg   string `json:"msg"`
	Stack string `json:"stack"`
}

func crashPath() string { return filepath.Join(filepath.Dir(statePath()), "crash.txt") }

// parseCrash — Go yozgan matndan birinchi "panic:"/"fatal error:" qatori va birinchi goroutine
func parseCrash(s string) *Crash {
	i := strings.Index(s, "panic: ")
	if j := strings.Index(s, "fatal error: "); j >= 0 && (i < 0 || j < i) {
		i = j
	}
	if i < 0 {
		return nil
	}
	s = s[i:]
	msg, rest, _ := strings.Cut(s, "\n")
	if k := strings.Index(rest, "\n\ngoroutine "); k > 0 && strings.Contains(rest[:k], "goroutine ") {
		rest = rest[:k]
	}
	if len(rest) > 2500 {
		rest = rest[:2500]
	}
	return &Crash{Msg: strings.TrimSpace(msg), Stack: strings.TrimSpace(strings.ToValidUTF8(rest, ""))}
}

// watchCrash — eski xatoni o'qiydi va yangisi shu faylga yozilishini yoqadi
func watchCrash() *Crash {
	var c *Crash
	if b, err := os.ReadFile(crashPath()); err == nil && len(b) > 0 {
		c = parseCrash(string(b))
	}
	_ = os.MkdirAll(filepath.Dir(crashPath()), 0o700)
	if f, err := os.OpenFile(crashPath(), os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o600); err == nil {
		_ = debug.SetCrashOutput(f, debug.CrashOptions{})
		_ = f.Close()
	}
	return c
}
