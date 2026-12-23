// Sayt manzildan aniqlanadi: brauzerning manzil qatori o'qiladi, kengaytma shart emas (extension/rules.js → siteOf bilan bir xil mantiq).
package main

import (
	"net"
	"net/url"
	"strings"
)

var siteDomains = map[string]string{
	"youtube.com": "site:youtube", "youtu.be": "site:youtube", "instagram.com": "site:instagram", "tiktok.com": "site:tiktok",
	"facebook.com": "site:facebook", "fb.com": "site:facebook", "x.com": "site:x", "twitter.com": "site:x", "reddit.com": "site:reddit",
	"twitch.tv": "site:twitch", "netflix.com": "site:netflix", "vk.com": "site:vk", "web.telegram.org": "site:telegram",
	"discord.com": "site:discord", "pinterest.com": "site:pinterest",
}

// urlHost — manzil qatoridagi matndan domen ("youtube.com/watch?v=…" ham bo'ladi). Manzil bo'lmasa "".
func urlHost(s string) string {
	s = strings.TrimSpace(s)
	if s == "" || strings.ContainsAny(s, " \t\n") {
		return ""
	}
	if i := strings.Index(s, "://"); i < 0 {
		s = "https://" + s
	}
	u, err := url.Parse(s)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") {
		return ""
	}
	h := strings.TrimPrefix(strings.ToLower(strings.TrimSuffix(u.Hostname(), ".")), "www.")
	if !strings.Contains(h, ".") || net.ParseIP(h) != nil {
		return ""
	}
	return h
}

func hostIs(h, dom string) bool { return h == dom || strings.HasSuffix(h, "."+dom) }

// SiteOfURL — manzil qaysi saytga tegishli.
func SiteOfURL(addr string, rules []Rule) (Site, bool) {
	h := urlHost(addr)
	if h == "" || h == "levelupday.github.io" {
		return Site{}, false
	}
	known := func(key string) *Site {
		for i := range KnownSites {
			if KnownSites[i].Key == key {
				return &KnownSites[i]
			}
		}
		return nil
	}
	for _, r := range rules {
		kw := strings.TrimPrefix(r.App, "site:")
		if kw == r.App || kw == "" || known(r.App) != nil {
			continue
		}
		if (strings.Contains(kw, ".") && hostIs(h, kw)) || (!strings.Contains(kw, ".") && strings.Contains(h, kw)) {
			lbl := r.Label
			if lbl == "" {
				lbl = kw
			}
			return Site{Key: r.App, Label: lbl, Match: kw}, true
		}
	}
	for d, key := range siteDomains {
		if hostIs(h, d) {
			return *known(key), true
		}
	}
	p := strings.Split(h, ".")
	n := 2
	if len(p) > 2 {
		switch p[len(p)-2] {
		case "co", "com", "org", "net", "gov", "edu", "ac":
			n = 3
		}
	}
	base := strings.Join(p[len(p)-n:], ".")
	return Site{Key: "site:" + base, Label: base, Match: base, Other: true}, true
}

// hasRule — brauzerning o'ziga (yoki uning turkumiga) qo'yilgan qoida bormi: unda notanish saytlar vaqti brauzer hisobida qoladi.
func hasRule(cfg *Config, exe string, cats map[string]string) bool {
	for _, r := range cfg.Rules {
		if r.On && (r.App == exe || (strings.HasPrefix(r.App, "cat:") && r.App[4:] == cats[exe])) {
			return true
		}
	}
	return false
}
