//go:build windows || linux || darwin

package main

import (
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestPAC(t *testing.T) {
	f, err := os.Open("../downloads/ads.txt")
	if err != nil {
		t.Skip(err)
	}
	defer f.Close()
	list := parseAds(f)
	if len(list) < 20000 {
		t.Fatal("ro'yxat kichik:", len(list))
	}
	pac := buildPAC(list, []string{"mgid.com", `x";alert(1)//`}, 47623)
	if len(pac) > 900<<10 { // Chrome 1 MB dan kattasini olmaydi
		t.Fatal("PAC katta:", len(pac))
	}
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("node yo'q")
	}
	js := string(pac) + `
var P="PROXY 127.0.0.1:47623",T={"an.yandex.ru":P,"AN.Yandex.ru":P,"x.y.applovin.com":P,"googleads.g.doubleclick.net":P,"google.com":"DIRECT","www.youtube.com":"DIRECT","mgid.com":"DIRECT","a.mgid.com":"DIRECT","localhost":"DIRECT","127.0.0.1":"DIRECT","kun.uz":"DIRECT","levelupday.github.io":"DIRECT","t.me":"DIRECT","fhfffabubxoqfwerawom.supabase.co":"DIRECT"};
for(var h in T){var r=FindProxyForURL("https://"+h+"/",h);if(r!=T[h])console.log("XATO",h,r);}
for(var i=0,n=0;i<20000;i++)if(FindProxyForURL("","sayt"+i+".oddiy"+i+".uz")!="DIRECT")n++;if(n>2)console.log("XATO yolg'on moslik",n);`
	p := filepath.Join(t.TempDir(), "p.js")
	js += "\nfor(var q of require('fs').readFileSync(" + jsStr("../downloads/ads.txt") + ",'utf8').split(/\\r?\\n/).filter(function(x){return x&&x[0]!='#'&&x!='mgid.com'}))if(FindProxyForURL('',q)!=P){console.log('XATO topilmadi',q);break}"
	_ = os.WriteFile(p, []byte(js), 0o600)
	out, err := exec.Command(node, p).CombinedOutput()
	if err != nil || len(out) > 0 {
		t.Fatal(err, string(out))
	}
}

func TestAdsGate(t *testing.T) {
	adsHits.Store(0)
	s := httptest.NewServer(adsGate(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(204) })))
	defer s.Close()
	for req, want := range map[string]string{"CONNECT an.yandex.ru:443 HTTP/1.1": "403", "GET http://an.yandex.ru/a.js HTTP/1.1": "403", "GET /focusgate/id HTTP/1.1": "204"} {
		c, err := net.Dial("tcp", s.Listener.Addr().String())
		if err != nil {
			t.Fatal(err)
		}
		_, _ = c.Write([]byte(req + "\r\nHost: an.yandex.ru\r\n\r\n"))
		b := make([]byte, 64)
		n, _ := c.Read(b)
		c.Close()
		if !strings.Contains(string(b[:n]), want) {
			t.Error(req, string(b[:n]))
		}
	}
	if adsHits.Load() != 2 {
		t.Error("hisob", adsHits.Load())
	}
}
