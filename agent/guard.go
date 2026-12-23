// Ishonchli soat, yopishdan oldingi muhlat, Pomodoro va kalendar bo'yicha fokus (tizimga bog'liq emas — core_test.go da tekshiriladi).
package main

import (
	"sync"
	"time"
)

// ---------- 🕒 Ishonchli soat ----------
// Kompyuter soati o'zgartirilsa ham limitlar aldanmasin: vaqt serverdan olinadi, oralig'i esa bootMs() bilan o'lchanadi
// (kompyuter yoqilgandan beri o'tgan vaqt; uyqu rejimini ham hisoblaydi va soat o'zgarishiga bog'liq emas).
type trustedClock struct {
	mu         sync.Mutex
	base, boot int64 // ms: shu bootdagi haqiqiy vaqt
}

var clock trustedClock

// start — dastur ochilganda: tizim soati, lekin oxirgi saqlangan vaqtdan orqaga ketmaydi.
func (c *trustedClock) start(wall, last, boot int64) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if wall < last {
		wall = last
	}
	c.base, c.boot = wall, boot
}

// set — serverdan kelgan aniq vaqt.
func (c *trustedClock) set(server, boot int64) {
	if server <= 0 {
		return
	}
	c.mu.Lock()
	c.base, c.boot = server, boot
	c.mu.Unlock()
}

func (c *trustedClock) at(boot int64) int64 {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.base + boot - c.boot
}

// Now — qoidalar va hisob uchun vaqt (time.Now() o'rniga).
func Now() time.Time {
	clock.mu.Lock()
	ready := clock.base > 0
	clock.mu.Unlock()
	if !ready {
		return time.Now()
	}
	return time.UnixMilli(clock.at(bootMs()))
}

// ---------- 💾 Yopishdan oldingi muhlat ----------
const (
	graceDefault = 30               // soniya: "ishingizni saqlang" ogohlantirishidan yopishgacha
	forceAfter   = 15 * time.Second // yumshoq so'rovga javob bermasa — majburan
)

type graceAct int

const (
	actWait  graceAct = iota // kutamiz
	actWarn                  // muhlat boshlandi: ogohlantirish chiqariladi
	actClose                 // yumshoq yopish ("Saqlansinmi?" oynasi chiqishi mumkin)
	actKill                  // majburan yopish
)

type graceEntry struct{ deadline, closed time.Time }

// graceBook — qaysi dastur ruxsatli paytda ochilgan, qaysisiga muhlat berilgan.
type graceBook struct {
	open  map[string]bool // oldingi tekshiruvda ishlab turgan va bloklanmagan
	list  map[string]*graceEntry
	first bool
}

func newGraceBook() *graceBook {
	return &graceBook{open: map[string]bool{}, list: map[string]*graceEntry{}, first: true}
}

// allowed — dastur ishlayapti va hozir ruxsat etilgan.
func (g *graceBook) allowed(exe string) { g.open[exe] = true; delete(g.list, exe) }

// blocked — dastur bloklangan va ishlayapti: nima qilish kerak. Bloklangan paytda yangi ochilganiga muhlat yo'q.
func (g *graceBook) blocked(exe string, now time.Time, sec int) graceAct {
	e := g.list[exe]
	if e == nil {
		if sec <= 0 || !(g.open[exe] || g.first) {
			e = &graceEntry{deadline: now}
			g.list[exe] = e
		} else {
			g.list[exe] = &graceEntry{deadline: now.Add(time.Duration(sec) * time.Second)}
			delete(g.open, exe)
			return actWarn
		}
	}
	if now.Before(e.deadline) {
		return actWait
	}
	if e.closed.IsZero() {
		e.closed = now
		return actClose
	}
	if now.Sub(e.closed) >= forceAfter {
		return actKill
	}
	return actWait
}

// end — tekshiruv oxiri: yopilgan dasturlar unutiladi (qayta ochilsa — muhlatsiz yopiladi).
func (g *graceBook) end(running func(exe string) bool) {
	g.first = false
	for exe := range g.open {
		if !running(exe) {
			delete(g.open, exe)
		}
	}
	for exe := range g.list {
		if !running(exe) {
			delete(g.list, exe)
		}
	}
}

// GraceSec — sozlamadagi muhlat (yo'q bo'lsa — 30 s; 0 — darhol).
func (c *Config) GraceSec() int {
	if c.Grace == nil {
		return graceDefault
	}
	if *c.Grace < 0 || *c.Grace > 300 {
		return graceDefault
	}
	return *c.Grace
}

// ---------- 🍅 Pomodoro ----------
// Pomo — ish va tanaffus navbati. extension/rules.js va focusgate.js dagi pomoAt bilan bir xil hisob.
type Pomo struct {
	Start  int64 `json:"start"` // ms
	Work   int   `json:"work"`  // daqiqa
	Brk    int   `json:"brk"`
	Long   int   `json:"long"`  // har Every raunddan keyingi uzun tanaffus
	Every  int   `json:"every"`
	Rounds int   `json:"rounds"`
}

type PomoPhase struct {
	On    bool // Pomodoro davom etyapti
	Work  bool // hozir ish (fokus) vaqti
	Round int  // 1 dan
	End   int64
}

func (p *Pomo) At(ms int64) PomoPhase {
	if p == nil || p.Start <= 0 || p.Work <= 0 || p.Rounds <= 0 || p.Rounds > 24 || ms < p.Start {
		return PomoPhase{}
	}
	t := p.Start
	for i := 1; i <= p.Rounds; i++ {
		t += int64(p.Work) * 60000
		if ms < t {
			return PomoPhase{true, true, i, t}
		}
		if i == p.Rounds {
			break // oxirgi raunddan keyin tanaffus yo'q
		}
		b := p.Brk
		if p.Every > 0 && i%p.Every == 0 && p.Long > 0 {
			b = p.Long
		}
		t += int64(b) * 60000
		if ms < t {
			return PomoPhase{true, false, i, t}
		}
	}
	return PomoPhase{}
}

// CalEvent — kalendardagi dars yoki ish (server hisoblaydi): shu vaqtda fokus o'zi yoqiladi.
type CalEvent struct {
	S int64  `json:"s"` // ms
	E int64  `json:"e"`
	T string `json:"t"`
}

func calOn(cfg *Config, ms int64) bool {
	for _, e := range cfg.CalEvents {
		if ms >= e.S && ms < e.E {
			return true
		}
	}
	return false
}

// FocusBusy — fokus sessiyasi tugamagan (Pomodoro tanaffusi ham kiradi): qat'iy rejimda chiqib bo'lmaydi.
func FocusBusy(cfg *Config, t time.Time) bool {
	return cfg.FocusUntil > t.UnixMilli() || cfg.Pomo.At(t.UnixMilli()).On
}
