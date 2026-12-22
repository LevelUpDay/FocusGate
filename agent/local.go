//go:build windows || linux || darwin

// Mahalliy aloqa: brauzer kengaytmasi shu kompyuterdagi FocusGate'ni topadi va o'zini shu kompyuterga bog'laydi.
// Faqat 127.0.0.1 da tinglaydi; ekranda turgan (faol) foydalanuvchining FocusGate'i javob beradi (activeSession).
package main

import (
	"encoding/json"
	"fmt"
	"net"
	"net/http"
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
	srv := &http.Server{Handler: mux, ReadHeaderTimeout: 3 * time.Second, ReadTimeout: 5 * time.Second, WriteTimeout: 5 * time.Second}
	// Boshqa Windows foydalanuvchisining FocusGate'i portni egallagan bo'lishi mumkin — keyingisini olamiz
	for {
		for _, p := range localPorts {
			ln, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", p))
			if err != nil {
				continue
			}
			_ = srv.Serve(ln) // odatda qaytmaydi
		}
		time.Sleep(time.Minute) // hamma port band — keyinroq qayta urinamiz
	}
}
