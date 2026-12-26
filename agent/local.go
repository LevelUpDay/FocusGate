//go:build windows || linux || darwin

// Mahalliy aloqa: brauzer kengaytmasi shu kompyuterdagi FocusGate'ni topadi va o'zini shu kompyuterga bog'laydi.
// Faqat 127.0.0.1 da tinglaydi; ekranda turgan (faol) foydalanuvchining FocusGate'i javob beradi (activeSession).
package main

import (
	"bytes"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"time"
)

// Kengaytma shu portlarni ketma-ket tekshiradi (extension/background.js → LOCAL_PORTS)
var localPorts = []int{47623, 47624, 47625, 47626, 47627}

func localServer() {
	mux := http.NewServeMux()
	mux.HandleFunc("/focusgate/id", func(w http.ResponseWriter, r *http.Request) {
		// DNS rebinding'dan himoya: faqat to'g'ridan-to'g'ri 127.0.0.1 so'rovlari
		if host, _, _ := net.SplitHostPort(r.Host); host != "127.0.0.1" {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		st.mu.Lock()
		id, tok := st.DeviceID, st.Token
		st.mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		active := activeSession()
		if tok == "" || id == "" || !active {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"app": "focusgate", "id": id, "v": Version})
	})
	// Dastur yorlig'i qayta bosildi: ikkinchi nusxa ishlab turganiga "oynani ko'rsat" deydi (kalit — faqat shu foydalanuvchi o'qiydigan faylda)
	key := make([]byte, 16)
	_, _ = rand.Read(key)
	secret := hex.EncodeToString(key)
	mux.HandleFunc("/focusgate/show", func(w http.ResponseWriter, r *http.Request) {
		if host, _, _ := net.SplitHostPort(r.Host); host != "127.0.0.1" || r.Method != "POST" || subtle.ConstantTimeCompare([]byte(r.Header.Get("X-FocusGate")), []byte(secret)) != 1 {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		go openApp("")
		w.WriteHeader(http.StatusNoContent)
	})
	// Google orqali kirish brauzerda tugadi: bir martalik kod oynaga uzatiladi. Kod faqat oynada saqlangan PKCE kaliti bilan ishlaydi.
	mux.HandleFunc("/focusgate/login", func(w http.ResponseWriter, r *http.Request) {
		code := r.URL.Query().Get("code")
		if host, _, _ := net.SplitHostPort(r.Host); host != "127.0.0.1" || !loginCode.MatchString(code) {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Referrer-Policy", "no-referrer")
		if !windowOpen() {
			_, _ = io.WriteString(w, donePage(Tr("login_closed")))
			return
		}
		deskSend(map[string]any{"t": "oauth", "code": code})
		go openApp("")
		_, _ = io.WriteString(w, donePage(Tr("login_done")))
	})
	mux.HandleFunc(pacPath, servePAC)
	srv := &http.Server{Handler: adsGate(mux), ReadHeaderTimeout: 3 * time.Second, ReadTimeout: 5 * time.Second, WriteTimeout: 5 * time.Second}
	// Boshqa Windows foydalanuvchisining FocusGate'i portni egallagan bo'lishi mumkin — keyingisini olamiz
	for {
		for _, p := range localPorts {
			ln, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", p))
			if err != nil {
				continue
			}
			localPort.Store(int32(p))
			if b, err := json.Marshal(localInfo{p, secret}); err == nil {
				_ = os.MkdirAll(filepath.Dir(localFile()), 0o700)
				_ = os.WriteFile(localFile(), b, 0o600)
			}
			deskState()
			_ = srv.Serve(ln) // odatda qaytmaydi
		}
		time.Sleep(time.Minute) // hamma port band — keyinroq qayta urinamiz
	}
}

type localInfo struct {
	Port int    `json:"port"`
	Key  string `json:"key"`
}

var loginCode = regexp.MustCompile(`^[A-Za-z0-9_-]{8,200}$`)

func localFile() string { return filepath.Join(filepath.Dir(statePath()), "local.json") }

// showRunning — ishlab turgan nusxaga oynasini ko'rsatishni aytadi. U endi ishga tushayotgan bo'lsa, bir necha soniya kutadi.
func showRunning() bool {
	allowForeground()
	c := &http.Client{Timeout: 3 * time.Second, Transport: &http.Transport{}} // proksisiz
	for i := 0; i < 8; i++ {
		var in localInfo
		if b, err := os.ReadFile(localFile()); err == nil && json.Unmarshal(b, &in) == nil && in.Port > 0 {
			req, _ := http.NewRequest("POST", fmt.Sprintf("http://127.0.0.1:%d/focusgate/show", in.Port), bytes.NewReader(nil))
			req.Header.Set("X-FocusGate", in.Key)
			if res, err := c.Do(req); err == nil {
				res.Body.Close()
				if res.StatusCode == http.StatusNoContent {
					return true
				}
			}
		}
		time.Sleep(700 * time.Millisecond)
	}
	return false
}

func donePage(msg string) string {
	return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Timelatch</title><body style="margin:0;height:100vh;display:grid;place-items:center;background:#fff;color:#2C1D12;font:20px system-ui,sans-serif;text-align:center"><p style="padding:24px;max-width:32em">` + msg + `</p>`
}
