package main

import (
	"encoding/json"
	"os"
	"testing"
	"time"
)

func TestSwayTree(t *testing.T) {
	var n swayNode
	if err := json.Unmarshal([]byte(`{"id":1,"nodes":[{"id":2,"nodes":[{"id":5,"pid":10,"app_id":"foot","name":"a","focused":false}],"floating_nodes":[{"id":7,"pid":11,"app_id":null,"name":"b","focused":true,"window_properties":{"class":"Steam"}}]}]}`), &n); err != nil {
		t.Fatal(err)
	}
	if f := n.find(); f == nil || f.ID != 7 || f.Props.Class != "Steam" {
		t.Fatalf("topilmadi: %+v", f)
	}
}

func TestWlMsg(t *testing.T) {
	if b := wlMsg(2, 0, uint32(9), "wl_seat", uint32(1), uint32(4)); len(b) != 8+4+4+8+4+4 {
		t.Fatalf("uzunlik %d", len(b))
	}
}

// TestWaylandLive — haqiqiy Wayland sessiyasida (FG_WL_LIVE=1, bitta oyna ochiq turganda).
func TestWaylandLive(t *testing.T) {
	if os.Getenv("FG_WL_LIVE") == "" {
		t.Skip("faqat Wayland sessiyasida")
	}
	idleAfter = 5
	var fg Foreground
	var ok bool
	for i := 0; i < 40 && !ok; i++ {
		fg, ok = GetForeground()
		time.Sleep(250 * time.Millisecond)
		if !ok {
			wl.tried = time.Time{}
		}
	}
	t.Logf("faol: %+v ok=%v yo'l=%T", fg, ok, wl.b)
	if !ok || wl.b == nil {
		t.Fatal("faol oyna topilmadi")
	}
	s, idle := wlIdle()
	m, mut := mutterIdle()
	t.Logf("bo'sh: ext-idle %d %v, mutter %d %v", s, idle, m, mut)
	Minimize(fg.HWND)
	time.Sleep(1200 * time.Millisecond)
	if f2, on := GetForeground(); on && f2.HWND == fg.HWND {
		t.Errorf("yig'ilmadi: %+v", f2)
	}
	Restore(fg.HWND)
	time.Sleep(1200 * time.Millisecond)
	if f2, on := GetForeground(); !on || f2.HWND != fg.HWND {
		t.Errorf("qaytmadi: %+v %v", f2, on)
	}
	if os.Getenv("FG_WL_IDLE") != "" {
		time.Sleep(time.Duration(idleAfter+3) * time.Second)
		if s, on := wlIdle(); !on || s < idleAfter {
			t.Errorf("bo'sh turish: %d %v", s, on)
		}
	}
}

// TestGnomeInstall — kengaytma fayllari va gsettings (faqat alohida HOME'da: FG_GNOME_TEST=1).
func TestGnomeInstall(t *testing.T) {
	if os.Getenv("FG_GNOME_TEST") == "" {
		t.Skip()
	}
	fresh, ok := gnomeWrite()
	if !fresh || !ok || !gnomeEnable(true) {
		t.Fatalf("o'rnatilmadi: %v %v (GNOME %d)", fresh, ok, gnomeMajor())
	}
}
