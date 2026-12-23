//go:build windows || linux || darwin

package main

import (
	"strings"
	"sync"
	"time"
)

var (
	urlMu  sync.Mutex
	urlKey string
	urlVal string
	urlAt  time.Time
)

// browserURL — faol brauzer tabining manzili; aniqlab bo'lmasa "" (yozilayotgan manzil hisobga olinmaydi).
func browserURL(fg Foreground) string {
	if !Browsers[fg.Exe] {
		return ""
	}
	k := itoa(int(fg.HWND)) + "|" + fg.Title
	urlMu.Lock()
	defer urlMu.Unlock()
	if k == urlKey && time.Since(urlAt) < 900*time.Millisecond {
		return urlVal
	}
	v := readURL(fg)
	if urlHost(v) == "" && !strings.Contains(v, "://") {
		v = ""
	}
	urlKey, urlVal, urlAt = k, v, time.Now()
	return v
}

// siteNow — faol tab qaysi sayt: avval manzildan (aniq), bo'lmasa oyna sarlavhasidan.
func siteNow(fg Foreground, rules []Rule) (Site, bool) {
	if u := browserURL(fg); u != "" {
		s, ok := SiteOfURL(u, rules)
		// Maxfiy oynadagi notanish saytlar nomi yozilmaydi — faqat qoidalar ishlaydi
		if t := strings.ToLower(fg.Title); s.Other && (strings.Contains(t, "inprivate") || strings.Contains(t, "private browsing") || strings.Contains(t, "incognito")) {
			return Site{}, false
		}
		return s, ok
	}
	return SiteOf(fg.Title, rules)
}

func activeNow(fg Foreground, rules []Rule, cats map[string]string) bool {
	idle, key := IdleSeconds(), ""
	if idle >= 120 && Browsers[fg.Exe] {
		s, _ := siteNow(fg, rules)
		key = s.Key
	}
	return activeUse(idle, fg.Exe, key, cats)
}
