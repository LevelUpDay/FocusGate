//go:build windows || linux || darwin

package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestSiteOfURL(t *testing.T) {
	rules := []Rule{{App: "site:kun.uz", Label: "Kun.uz"}, {App: "site:youtube"}}
	for in, want := range map[string]string{
		"youtube.com/watch?v=1": "site:youtube", "https://m.youtube.com/": "site:youtube", "https://www.google.com/search?q=youtube": "site:google.com",
		"kun.uz/news": "site:kun.uz", "https://news.bbc.co.uk/a": "site:bbc.co.uk", "docs.github.com": "site:github.com", "notyoutube.com": "site:notyoutube.com",
		"chrome://settings": "", "you": "", "salom dunyo.uz": "", "127.0.0.1:8080": "", "localhost:3000": "", "https://levelupday.github.io/FocusGate/": "", "": "",
	} {
		if s, _ := SiteOfURL(in, rules); s.Key != want {
			t.Errorf("%q → %q, kerak %q", in, s.Key, want)
		}
	}
	if s, _ := SiteOfURL("github.com", nil); !s.Other {
		t.Error("notanish sayt belgilanishi kerak")
	}
}

func TestSavePath(t *testing.T) {
	d := t.TempDir()
	if p := savePath(d, "../../x.csv"); p != filepath.Join(d, "x.csv") {
		t.Fatal(p)
	}
	_ = os.WriteFile(filepath.Join(d, "x.csv"), nil, 0o600)
	if p := savePath(d, "x.csv"); p != filepath.Join(d, "x (2).csv") {
		t.Fatal(p)
	}
	for _, n := range []string{"a.exe", "a", ".csv", "b.desktop", "c.sh"} {
		if p := savePath(d, n); p != "" && filepath.Dir(p) != d || n != ".csv" && p != "" {
			t.Fatal(n, p)
		}
	}
}
