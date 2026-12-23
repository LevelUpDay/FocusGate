//go:build windows || linux || darwin

// Dastur oynasi (Telegram'dagidek): ichida FocusGate'ning o'zi ochiladi, brauzer kerak emas.
// Sahifa (desk.js) bilan xabarlar JSON ko'rinishida almashadi. Windows va Linux'da oyna alohida jarayon
// (window_child.go), Mac'da shu jarayonning o'zida (window_darwin.go).
package main

import (
	"encoding/base64"
	"encoding/json"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync/atomic"
	"time"
)

var deskURL = AppURL + "?src=desktop"

var localPort atomic.Int32 // localServer() tinglayotgan port (Google orqali kirish javobi shu yerga qaytadi)

type deskMsg struct {
	T     string `json:"t"`
	URL   string `json:"url"`
	Name  string `json:"name"`
	B64   string `json:"b64"`
	Force bool   `json:"force"`
}

// deskInit — har sahifa yuklanishidan oldin qo'yiladigan kod: sahifa dastur ichida ekanini shundan biladi.
func deskInit(post string) string {
	b, _ := json.Marshal(map[string]any{"v": Version, "os": strings.ToLower(osLabel)})
	return "if(location.origin===" + jsStr(originOf(AppURL)) + "){window.FGDesk=" + string(b) + ";window.FGDesk.post=function(o){" + post + "};}"
}

func jsStr(s string) string { b, _ := json.Marshal(s); return string(b) }

func originOf(u string) string {
	p, err := url.Parse(u)
	if err != nil {
		return ""
	}
	return p.Scheme + "://" + p.Host
}

func deskSend(o map[string]any) {
	b, _ := json.Marshal(o)
	winEval("window.FGDesk&&FGDesk.on&&FGDesk.on(" + string(b) + ")")
}

func deskState() {
	st.mu.Lock()
	id, tok := st.DeviceID, st.Token
	st.mu.Unlock()
	deskSend(map[string]any{"t": "state", "paired": tok != "", "id": id, "port": localPort.Load(), "auto": AutostartEnabled(), "ax": platformNote() != ""})
}

// onDesk — oynadagi sahifadan kelgan xabar.
func onDesk(raw string) {
	var m deskMsg
	if len(raw) > 24<<20 || json.Unmarshal([]byte(raw), &m) != nil {
		return
	}
	if os.Getenv("FOCUSGATE_DEV") != "" && m.T != "save" { // sinov jurnali
		if f, err := os.OpenFile(filepath.Join(filepath.Dir(statePath()), "desk.log"), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600); err == nil {
			_, _ = f.WriteString(m.T + "\n")
			f.Close()
		}
	}
	switch m.T {
	case "hello":
		deskState()
	case "pair":
		st.mu.Lock()
		has := st.Token != ""
		st.mu.Unlock()
		if has && !m.Force {
			deskState()
			return
		}
		go pairInWindow()
	case "open":
		if u, err := url.Parse(m.URL); err == nil && (u.Scheme == "https" || u.Scheme == "mailto" || strings.HasPrefix(m.URL, "http:") && strings.HasPrefix(AppURL, "http:")) {
			openURL(u.String())
		}
	case "save":
		saveDownload(m.Name, m.B64)
	case "auto":
		on := !AutostartEnabled()
		if SetAutostart(on, exePath) == nil && mAuto != nil {
			if on {
				mAuto.Check()
			} else {
				mAuto.Uncheck()
			}
		}
		deskState()
	case "ax":
		platformAsk()
	}
}

// pairInWindow — kompyuterni oynadagi akkauntga ulash: kod so'raladi, sahifa tasdiqlaydi, foydalanuvchi hech narsa bosmaydi.
func pairInWindow() {
	pairMu.Lock()
	if pairBusy {
		c := pairCode
		pairMu.Unlock()
		if c != "" {
			deskSend(map[string]any{"t": "code", "code": c})
		}
		return
	}
	pairBusy = true
	pairMu.Unlock()
	done := func() { pairMu.Lock(); pairBusy, pairCode = false, ""; pairMu.Unlock() }
	defer done()
	name := deviceName()
	code, err := PairStart(name)
	if err != nil {
		setStatus(Tr("no_net_pair"))
		deskSend(map[string]any{"t": "pairfail"})
		return
	}
	pairMu.Lock()
	pairCode = code
	pairMu.Unlock()
	deskSend(map[string]any{"t": "code", "code": code})
	for i := 0; i < 90; i++ {
		time.Sleep(time.Second)
		tok, err := PairPoll(code)
		if err == ErrExpired {
			break
		}
		if tok != "" {
			savePaired(tok, name)
			doSync()
			deskState()
			return
		}
	}
	deskSend(map[string]any{"t": "pairfail"})
}

var badName = regexp.MustCompile(`[^\p{L}\p{N}._ -]+`)

// savePath — Yuklamalar papkasidagi bo'sh nom; faqat FocusGate o'zi chiqaradigan turlar (csv, json, png).
func savePath(dir, name string) string {
	name = strings.TrimLeft(badName.ReplaceAllString(filepath.Base(strings.ReplaceAll(name, `\`, "/")), "-"), ". ")
	ext := strings.ToLower(filepath.Ext(name))
	if ext != ".csv" && ext != ".json" && ext != ".png" {
		return ""
	}
	base := strings.TrimSuffix(name, filepath.Ext(name))
	if r := []rune(base); len(r) > 80 {
		base = string(r[:80])
	}
	p := filepath.Join(dir, base+ext)
	for i := 2; i < 200; i++ {
		if _, err := os.Lstat(p); os.IsNotExist(err) {
			return p
		}
		p = filepath.Join(dir, base+" ("+itoa(i)+")"+ext)
	}
	return ""
}

func saveDownload(name, b64 string) {
	data, err := base64.StdEncoding.DecodeString(b64)
	if err != nil {
		return
	}
	dir := downloadsDir()
	_ = os.MkdirAll(dir, 0o755)
	p := savePath(dir, name)
	if p == "" || os.WriteFile(p, data, 0o644) != nil {
		deskSend(map[string]any{"t": "savefail"})
		return
	}
	deskSend(map[string]any{"t": "saved", "name": filepath.Base(p)})
}

// offlineHTML — internet bo'lmasa oynada ko'rinadigan sahifa.
func offlineHTML() string {
	return `<!doctype html><meta charset="utf-8"><title>Timelatch</title><body style="margin:0;height:100vh;display:grid;place-items:center;background:#fff;color:#2C1D12;font:16px system-ui,sans-serif;text-align:center"><div><h2 style="margin:0 0 8px">` +
		Tr("off_title") + `</h2><p style="margin:0 0 20px;color:#6b5a4c">` + Tr("off_body") + `</p><button onclick="location.href='` + deskURL + `'" style="border:0;border-radius:10px;background:#6F4323;color:#fff;font:600 15px system-ui,sans-serif;padding:12px 22px;cursor:pointer">` + Tr("off_retry") + `</button></div>`
}
