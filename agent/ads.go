//go:build windows || linux || darwin

// 🚫 Reklama bloki: kompyuterdagi barcha brauzerlarda, kengaytmasiz va administrator huquqisiz.
// Tizimga "avtomatik proksi" fayli (PAC) ko'rsatiladi: reklama domenlari 127.0.0.1 dagi yopiq eshikka boradi, qolgan hammasi
// to'g'ridan-to'g'ri ketadi. Sayt trafigi FocusGate orqali o'tmaydi va ko'rinmaydi. O'z proksisi bor odamga tegilmaydi.
package main

import (
	"bufio"
	"bytes"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// AdsCfg — cfg.ads: saytdagi "Reklamani bloklash" bo'limi. PC — tizim bo'yicha blok (standart holatda o'chiq).
type AdsCfg struct {
	Off   bool     `json:"off"`
	PC    bool     `json:"pc"`
	Allow []string `json:"allow"`
}

func (c *Config) AdsOn() bool { return c.Ads != nil && c.Ads.PC && !c.Ads.Off }

// AdsStat — saytga boradigan hisob: kun, bugun, jami va holat (on | proxy — kompyuterda boshqa proksi bor | err).
type AdsStat struct {
	D string `json:"d"`
	N int    `json:"n"`
	T int    `json:"t"`
	S string `json:"s,omitempty"`
}

const (
	pacPath  = "/focusgate/ads.pac"
	adsFresh = 3 * 24 * time.Hour
)

var (
	adsMu   sync.Mutex
	adsPac  []byte
	adsRev  string // ro'yxat o'zgarsa, manzil ham o'zgaradi — brauzer yangisini oladi
	adsHits atomic.Int64
	domRe   = regexp.MustCompile(`^[a-z0-9-]+(\.[a-z0-9-]+)+$`)
)

func adsFile() string { return filepath.Join(filepath.Dir(statePath()), "ads.txt") }

func parseAds(r io.Reader) []string {
	var out []string
	s := bufio.NewScanner(r)
	for s.Scan() {
		if d := strings.TrimSpace(s.Text()); domRe.MatchString(d) {
			out = append(out, d)
		}
	}
	return out
}

// fnv — FNV-1a (32 bit), PAC ichidagi h() bilan bir xil
func fnv(s string) uint32 {
	h := uint32(2166136261)
	for i := 0; i < len(s); i++ {
		h ^= uint32(s[i])
		h *= 16777619
	}
	return h
}

const b85 = `!#$%()*+,-./0123456789:;=?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[]^_abcdefghijklmnopqrstuvwxyz{|`

func pack(h uint32) string {
	var b [5]byte
	for i := 4; i >= 0; i-- {
		b[i] = b85[h%85]
		h /= 85
	}
	return string(b[:])
}

// buildPAC — 59 ming domen 300 KB ga sig'adi: har biri 5 belgilik iz, saralangan qatorda ikkilik qidiruv.
func buildPAC(domains, allow []string, port int) []byte {
	seen := make(map[string]bool, len(domains))
	keys := make([]string, 0, len(domains))
	for _, d := range domains {
		if k := pack(fnv(d)); !seen[k] {
			seen[k] = true
			keys = append(keys, k)
		}
	}
	sort.Strings(keys)
	var ok []string
	for _, a := range allow {
		if a = strings.ToLower(a); domRe.MatchString(a) {
			ok = append(ok, jsStr(a)+":1")
		}
	}
	var b bytes.Buffer
	fmt.Fprintf(&b, "// Timelatch reklama bloki. Ro'yxat: AdGuard filtrlari (GPL-3.0)\nvar A={%s},B=\"%s\",N=%d;\nvar D=\"%s\";\n", strings.Join(ok, ","), b85, len(keys), strings.Join(keys, ""))
	fmt.Fprintf(&b, `function k(s){var h=2166136261,i,r="";for(i=0;i<s.length;i++){h^=s.charCodeAt(i);h=(h+(h<<1)+(h<<4)+(h<<7)+(h<<8)+(h<<24))>>>0;}for(i=0;i<5;i++){r=B.charAt(h%%85)+r;h=Math.floor(h/85);}return r;}
function has(s){var x=k(s),a=0,b=N-1,m,y;while(a<=b){m=(a+b)>>1;y=D.substr(m*5,5);if(y==x)return true;if(y<x)a=m+1;else b=m-1;}return false;}
function FindProxyForURL(url,host){var h=host.toLowerCase(),i,bad=false;if(h.indexOf(".")<0||/^[0-9.:\[\]]+$/.test(h))return "DIRECT";while(h.indexOf(".")>0){if(A.hasOwnProperty(h))return "DIRECT";if(!bad&&has(h))bad=true;i=h.indexOf(".");h=h.substr(i+1);}return bad?"PROXY 127.0.0.1:%d":"DIRECT";}
`, port)
	return b.Bytes()
}

// adsList — diskdagi ro'yxat; eskirgan bo'lsa saytdan yangilanadi (bo'lmasa eskisi ishlayveradi).
func adsList() []string {
	f := adsFile()
	fi, err := os.Stat(f)
	if err != nil || time.Since(fi.ModTime()) > adsFresh {
		if b := adsFetch(); b != nil {
			_ = os.MkdirAll(filepath.Dir(f), 0o700)
			_ = os.WriteFile(f, b, 0o600)
		}
	}
	b, err := os.ReadFile(f)
	if err != nil {
		return nil
	}
	return parseAds(bytes.NewReader(b))
}

func adsFetch() []byte {
	c := &http.Client{Timeout: 60 * time.Second}
	res, err := c.Get(AppURL + "downloads/ads.txt")
	if err != nil {
		return nil
	}
	defer res.Body.Close()
	b, err := io.ReadAll(io.LimitReader(res.Body, 8<<20))
	if err != nil || res.StatusCode != http.StatusOK || len(parseAds(bytes.NewReader(b))) == 0 {
		return nil
	}
	return b
}

// adsGate — reklama so'rovlari shu yerda to'xtaydi (CONNECT yoki to'liq manzilli so'rov). Qolgani odatdagidek.
func adsGate(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodConnect || r.URL.IsAbs() {
			adsHits.Add(1)
			w.Header().Set("Connection", "close")
			w.WriteHeader(http.StatusForbidden)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func servePAC(w http.ResponseWriter, r *http.Request) {
	adsMu.Lock()
	b := adsPac
	adsMu.Unlock()
	if b == nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "application/x-ns-proxy-autoconfig")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(b)
}

func oursPAC(u string) bool {
	return strings.HasPrefix(u, "http://127.0.0.1:") && strings.Contains(u, pacPath)
}

// adsLoop — sozlamani kuzatadi. Yoqilganda PAC tizimga qo'yiladi, o'chirilganda yoki dastur yopilganda olib tashlanadi.
func adsLoop() {
	last, stat := "", ""
	var at, tried time.Time
	for ; ; time.Sleep(3 * time.Second) {
		st.mu.Lock()
		on, allow := st.Config.AdsOn(), []string(nil)
		if on {
			allow = append(allow, st.Config.Ads.Allow...)
		}
		if n := int(adsHits.Swap(0)); n > 0 {
			d := DayKey(Now())
			if st.Ads.D != d {
				st.Ads.D, st.Ads.N = d, 0
			}
			st.Ads.N += n
			st.Ads.T += n
		}
		st.Ads.S = stat
		st.mu.Unlock()
		port := int(localPort.Load())
		if !on {
			if last != "off" {
				_ = sysProxy("")
				last, stat = "off", ""
			}
			continue
		}
		key := fmt.Sprint(port, allow)
		if port == 0 || (last == key && time.Since(at) < time.Minute) {
			continue
		}
		if last != key || time.Since(at) > 6*time.Hour || !adsReady() {
			if time.Since(tried) < 30*time.Second { // internet yo'q: har 3 soniyada so'ramaydi
				continue
			}
			tried = time.Now()
			list := adsList()
			if len(list) == 0 {
				stat = "err"
				continue
			}
			b := buildPAC(list, allow, port)
			adsMu.Lock()
			adsPac, adsRev = b, fmt.Sprintf("%x", fnv(string(b)))
			adsMu.Unlock()
		}
		adsMu.Lock()
		u := fmt.Sprintf("http://127.0.0.1:%d%s?v=%s", port, pacPath, adsRev)
		adsMu.Unlock()
		switch err := sysProxy(u); err {
		case nil:
			stat = "on"
		case errProxyBusy:
			stat = "proxy"
		default:
			stat = "err"
		}
		last, at = key, time.Now()
	}
}

func adsReady() bool {
	adsMu.Lock()
	defer adsMu.Unlock()
	return adsPac != nil
}

// adsStop — dastur yopilayotganda: brauzer yo'q proksini qidirib qolmasin.
func adsStop() { _ = sysProxy("") }

type proxyErr string

func (e proxyErr) Error() string { return string(e) }

const errProxyBusy = proxyErr("proxy busy")
