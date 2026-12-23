//go:build windows || linux

// Oyna — alohida jarayon ("FocusGate --window"): yopilsa xotira to'liq bo'shaydi, u yiqilsa ham bloklash davom etadi.
// Agent bilan stdin/stdout orqali gaplashadi: har qatorda bitta JSON.
package main

import (
	"bufio"
	"encoding/json"
	"io"
	"os"
	"os/exec"
	"strings"
	"sync"
	"time"
)

type childCmd struct {
	T  string `json:"t"` // show | eval
	JS string `json:"js,omitempty"`
}

var (
	winMu     sync.Mutex
	winIn     io.WriteCloser
	winBroken bool // bu tizimda oyna ochilmadi — brauzer oynasi ishlatiladi
)

func winSend(c childCmd) bool {
	winMu.Lock()
	defer winMu.Unlock()
	if winIn == nil {
		return false
	}
	b, _ := json.Marshal(c)
	_, err := winIn.Write(append(b, '\n'))
	return err == nil
}

func winEval(js string) { winSend(childCmd{T: "eval", JS: js}) }

func windowOpen() bool { winMu.Lock(); defer winMu.Unlock(); return winIn != nil }

func openApp(hash string) {
	allowForeground()
	if winSend(childCmd{T: "show"}) {
		return
	}
	winMu.Lock()
	broken := winBroken
	winMu.Unlock()
	if broken || !windowSupported() {
		winMu.Lock()
		winBroken = true
		winMu.Unlock()
		openFallback()
		return
	}
	cmd := exec.Command(exePath, "--window", "--lang="+Lang())
	in, e1 := cmd.StdinPipe()
	out, e2 := cmd.StdoutPipe()
	if e1 != nil || e2 != nil {
		openFallback()
		return
	}
	winMu.Lock()
	if winIn != nil {
		winMu.Unlock()
		return
	}
	if cmd.Start() != nil {
		winMu.Unlock()
		openFallback()
		return
	}
	winIn = in
	winMu.Unlock()
	go func() {
		ready, t0 := false, time.Now()
		r := bufio.NewReaderSize(out, 1<<16)
		for {
			line, err := r.ReadString('\n')
			if line = strings.TrimSpace(line); line != "" {
				if line == `{"t":"_ready"}` {
					ready = true
				} else {
					go onDesk(line)
				}
			}
			if err != nil {
				break
			}
		}
		werr := cmd.Wait() // xatosiz tugagan bo'lsa — foydalanuvchi o'zi yopgan
		winMu.Lock()
		winIn = nil
		if !ready && werr != nil && time.Since(t0) < 5*time.Minute {
			winBroken = true
		}
		bad := winBroken
		winMu.Unlock()
		if bad {
			openFallback()
		}
	}()
}

// openFallback — oyna ochib bo'lmaydigan tizim: brauzer oynasi; ulanmagan bo'lsa ulash kodi bilan.
func openFallback() {
	st.mu.Lock()
	has := st.Token != ""
	st.mu.Unlock()
	if has {
		openBrowserApp()
	} else {
		go startPairing()
	}
}

// ---------- Oyna jarayoni ----------
var outMu sync.Mutex

func childOut(s string) {
	outMu.Lock()
	_, _ = os.Stdout.WriteString(strings.ReplaceAll(s, "\n", " ") + "\n")
	outMu.Unlock()
}

// childIn — agentdan buyruqlar; agent yopilsa (stdin tugasa) oyna ham yopiladi.
func childIn(do func(childCmd), end func()) {
	r := bufio.NewReaderSize(os.Stdin, 1<<16)
	for {
		line, err := r.ReadString('\n')
		var c childCmd
		if json.Unmarshal([]byte(line), &c) == nil && c.T != "" {
			do(c)
		}
		if err != nil {
			end()
			return
		}
	}
}
