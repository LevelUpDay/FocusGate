//go:build windows || linux || darwin

// FocusGate — kompyuter agenti (Windows va Linux; tizimga xos qismlar plat_*.go va win.go / x11_linux.go da).
//   - Har soniyada faol oynani o'qiydi va vaqtni hisoblaydi (bo'sh turilganda hisoblanmaydi)
//   - Har 2 soniyada qoidalarni tekshiradi: limit/jadval/doimiy/fokus — dastur yopiladi, sayt tabi yopiladi
//   - Har 45 soniyada FocusGate bilan sinxronlanadi (foydalanish → server, sozlamalar ← server)
//   - Tray menyusi: holat, bugungi vaqt, panelni ochish, avtoishga tushish, pauza, chiqish
package main

import (
	"io"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"fyne.io/systray"
)

var (
	st          *State
	exePath     string
	pairCode    string
	pairBusy    bool // oynadagi ulash davom etmoqda
	openAtStart bool
	pairMu      sync.Mutex
	status      = ""
	sessions    = map[uint32]time.Time{} // session limiti: PID → birinchi ko'rilgan vaqt
	lastNote    = map[string]time.Time{} // xabarlarni tez-tez chiqarmaslik uchun
	noteMu      sync.Mutex
)

func main() {
	exePath, _ = os.Executable()
	appMode := len(os.Args) == 1 // argumentsiz (ikki marta bosilgan) yoki "FocusGate" yorlig'i: ilova oynasini ochadi (agent ishlamayotgan bo'lsa — uni ham ishga tushiradi)
	for _, a := range os.Args[1:] {
		switch a {
		case "--uninstall":
			uninstall()
			return
		case "--app":
			appMode = true
		case "--window": // oyna jarayoni (agent o'zi ishga tushiradi)
			for _, b := range os.Args[1:] {
				if strings.HasPrefix(b, "--lang=") {
					SetLang(strings.TrimPrefix(b, "--lang="))
				}
			}
			runWindow()
			return
		}
	}
	waitLock := false // yangi o'rnatilgan / yangilangan nusxa: eski jarayon yopilishini kutadi
	for _, a := range os.Args[1:] {
		if a == "--updated" || a == "--first-run" {
			waitLock = true
		}
	}
	// 1) Avval o'rnatish (yuklab olingan joydan ishga tushirilgan bo'lsa). Bu qulf (mutex) olishdan OLDIN bo'lishi shart —
	//    aks holda o'rnatilgan nusxa "allaqachon ishlayapti" deb yopilib qolardi (v0.2.0 xatosi).
	if installIfNeeded() {
		return
	}
	ok := SingleInstance()
	for i := 0; !ok && waitLock && i < 30; i++ {
		time.Sleep(500 * time.Millisecond)
		ok = SingleInstance()
	}
	if !ok {
		// Dastur ishlab turibdi — hech narsa so'ramaymiz, oynasini ko'rsatamiz (Telegram kabi)
		if !showRunning() {
			restartFresh() // javob bermadi: eski versiya yoki qotib qolgan
		}
		return
	}
	lastCrash = watchCrash()
	st = LoadState()
	clock.start(time.Now().UnixMilli(), st.LastNow, bootMs())
	SetLang(st.Config.Lang)
	cleanupOld()
	if waitLock {
		st.AppsSentAt = 0 // yangi versiya — ro'yxatni qayta yuboramiz
	}
	openAtStart = appMode
	systray.Run(onReady, func() { _ = st.Save() })
}

// installIfNeeded — yuklab olingan FocusGate.exe ishga tushirilganda: eski nusxani to'xtatadi, o'zini
// %LOCALAPPDATA%\Programs\FocusGate ga ko'chiradi, avtoishga tushishni yoqadi va o'sha nusxani ishga tushiradi.
func installIfNeeded() bool {
	for _, a := range os.Args[1:] {
		if a == "--no-install" || a == "--background" || a == "--first-run" || a == "--updated" {
			return false
		}
	}
	dst := installedPath()
	if dst == "" || strings.EqualFold(filepath.Clean(exePath), filepath.Clean(dst)) {
		return false
	}
	_ = os.MkdirAll(filepath.Dir(dst), 0o755)
	// Ishlab turgan eski nusxa (har qanday versiya) yopiladi — yangi fayl uning o'rniga yoziladi
	killOthers()
	var err error
	for i := 0; i < 6; i++ {
		if err = installFile(exePath, dst); err == nil {
			break
		}
		time.Sleep(500 * time.Millisecond)
	}
	if err != nil {
		return false // ko'chirib bo'lmasa — joyida ishlayveramiz
	}
	_ = SetAutostart(true, dst)
	return launch(dst, "--first-run") == nil
}

func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	tmp := dst + ".new"
	out, err := os.Create(tmp)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		out.Close()
		return err
	}
	out.Close()
	_ = os.Chmod(tmp, 0o755) // Linux: bajariladigan fayl
	_ = os.Remove(dst)
	return os.Rename(tmp, dst)
}

// notify — tizim bildirishnomasi (Windows: toast, Linux: freedesktop Notifications). "!" bilan boshlangan kalit — doim ko'rsatiladi.
func notify(key, title, body string) {
	st.mu.Lock()
	c := st.Config
	st.mu.Unlock()
	if !strings.HasPrefix(key, "!") {
		if !c.NotifOn() || QuietNow(&c, Now()) {
			return
		}
		if strings.HasPrefix(key, "warn:") && c.NotifWarn != nil && !*c.NotifWarn {
			return
		}
		if !strings.HasPrefix(key, "warn:") && c.NotifBlock != nil && !*c.NotifBlock {
			return
		}
	} else if QuietNow(&c, Now()) && (strings.HasPrefix(key, "!eye") || strings.HasPrefix(key, "!break")) {
		return
	}
	noteMu.Lock()
	if t, ok := lastNote[key]; ok && time.Since(t) < 45*time.Second {
		noteMu.Unlock()
		return
	}
	lastNote[key] = time.Now()
	noteMu.Unlock()
	toast(title, body)
}

func reasonText(v Verdict) string {
	switch v.Reason {
	case "focus":
		return Tr("r_focus")
	case "always":
		return Tr("r_always")
	case "schedule":
		return Tr("r_schedule", v.Rule.From+"–"+v.Rule.To)
	case "daily":
		return Tr("r_daily", FmtDur(RuleMinutes(v.Rule, Now())*60))
	case "session":
		return Tr("r_session")
	case "mode":
		return Tr("r_mode", v.Rule.Label)
	case "allow":
		return Tr("r_allow")
	case "break":
		return Tr("r_break")
	case "weekly":
		return Tr("r_weekly")
	case "opens":
		return Tr("r_opens")
	case "total":
		return Tr("r_total")
	}
	return Tr("r_blocked")
}

// ---------- Tray ----------
var (
	mStatus, mToday, mFocus, mOpen, mPair, mAuto, mPause, mQuit *systray.MenuItem
)

func onReady() {
	systray.SetIcon(trayIcon)
	setTrayTitle()
	systray.SetTooltip("FocusGate v" + Version)
	vItem := systray.AddMenuItem("FocusGate v"+Version, "")
	vItem.Disable()
	if status == "" {
		status = Tr("starting")
	}
	mStatus = systray.AddMenuItem(status, "")
	mStatus.Disable()
	mToday = systray.AddMenuItem(Tr("today")+"—", "")
	mToday.Disable()
	mFocus = systray.AddMenuItem("", "")
	mFocus.Disable()
	mFocus.Hide()
	systray.AddSeparator()
	mOpen = systray.AddMenuItem(Tr("open"), Tr("open_tip"))
	mPair = systray.AddMenuItem(Tr("pair"), "")
	mAuto = systray.AddMenuItemCheckbox(Tr("autostart"), "", AutostartEnabled())
	mPause = systray.AddMenuItem(Tr("pause"), Tr("pause_tip"))
	platformMenu()
	systray.AddSeparator()
	mQuit = systray.AddMenuItem(Tr("quit"), "")

	go menuLoop()
	go trackLoop()
	go enforceLoop()
	go syncLoop()
	go localServer()
	go updateLoop()
	go ensureDesktop()
	if st.Token != "" {
		mPair.Hide()
	}
	go func() {
		time.Sleep(8 * time.Second)
		if n := platformNote(); n != "" {
			notify("!platform", "FocusGate", n)
		}
	}()
	first := false
	for _, a := range os.Args[1:] {
		first = first || a == "--first-run"
	}
	if first || openAtStart { // kompyuter yoqilganda (--background) oyna ochilmaydi va hech narsa so'ralmaydi
		openApp("")
	}
}

func menuLoop() {
	for {
		select {
		case <-mOpen.ClickedCh:
			openApp("")
		case <-mPair.ClickedCh:
			pairMu.Lock()
			c := pairCode
			pairMu.Unlock()
			if c != "" && !windowOpen() {
				openPair(c)
			} else {
				openApp("")
			}
		case <-mAuto.ClickedCh:
			on := !mAuto.Checked()
			if SetAutostart(on, exePath) == nil {
				if on {
					mAuto.Check()
				} else {
					mAuto.Uncheck()
				}
			}
		case <-mPause.ClickedCh:
			if st.Config.Strict {
				go MessageBox("FocusGate", Tr("strict_pause"), 0x30)
				continue
			}
			st.mu.Lock()
			st.Config.PauseUntil = Now().Add(15 * time.Minute).UnixMilli()
			st.mu.Unlock()
			notify("!pause", Tr("pause_title"), Tr("pause_body"))
		case <-mQuit.ClickedCh:
			if st.Config.Strict && FocusBusy(&st.Config, Now()) {
				go MessageBox("FocusGate", Tr("strict_quit"), 0x30)
				continue
			}
			_ = st.Save()
			systray.Quit()
			return
		}
	}
}

func setStatus(s string) {
	status = s
	if mStatus != nil {
		mStatus.SetTitle(s)
	}
}

// savePaired — olingan token saqlanadi: kompyuter akkauntga ulandi.
func savePaired(tok, name string) {
	st.mu.Lock()
	st.Token = tok
	st.DeviceID = ""
	st.DeviceName = name
	st.ResetSeen = Now().UnixMilli() // yangi ulangan qurilma eski tozalashlarni qo'llamaydi
	st.mu.Unlock()
	_ = st.Save()
	mPair.Hide()
	setStatus(Tr("paired_st", name))
}

// startPairing — brauzer orqali ulash (dastur oynasi ochilmaydigan tizimlarda).
func startPairing() {
	pairMu.Lock()
	if pairCode != "" || pairBusy {
		pairMu.Unlock()
		return
	}
	pairMu.Unlock()
	name := deviceName()
	code, err := PairStart(name)
	if err != nil {
		setStatus(Tr("no_net_pair"))
		return
	}
	pairMu.Lock()
	pairCode = code
	pairMu.Unlock()
	setStatus(Tr("pair_code", code))
	mPair.SetTitle(Tr("pair_confirm", code))
	// Ulash — oddiy brauzer tabida (akkauntga kirilgan joy); ochilmasa, kodni saytda qo'lda yozish mumkin
	openPair(code)
	notify("!pair", Tr("pair_title", code), Tr("pair_body"))
	deadline := time.Now().Add(15 * time.Minute)
	for time.Now().Before(deadline) {
		time.Sleep(3 * time.Second)
		tok, err := PairPoll(code)
		if err == ErrExpired {
			break
		}
		if tok != "" {
			pairMu.Lock()
			pairCode = ""
			pairMu.Unlock()
			savePaired(tok, name)
			notify("!paired", Tr("paired_title"), Tr("paired_body"))
			go doSync()
			return
		}
	}
	pairMu.Lock()
	pairCode = ""
	pairMu.Unlock()
	mPair.SetTitle(Tr("pair"))
	setStatus(Tr("pair_expired"))
}

// ---------- Hisoblash ----------
func trackLoop() {
	tick := time.NewTicker(time.Second)
	saveT, lastPomo := Now(), PomoPhase{}
	var eyeStart, eyeLast time.Time
	lastApp, lastActive := "", map[string]time.Time{} // ochilishlar soni: boshqa ilovadan o'tilsa (30 s dan ko'p tanaffus bilan)
	for range tick.C {
		now := Now()
		st.mu.Lock()
		cfg, cats := st.Config, st.AppCats
		st.mu.Unlock()
		if !cfg.TrackOn() {
			lastApp = ""
		} else if fg, ok := GetForeground(); ok && activeNow(fg, cfg.Rules, cats) {
			if !noTrack[fg.Exe] && !strings.HasPrefix(fg.Exe, "focusgate") {
				app, label := fg.Exe, FileDescription(fg.Path)
				if Browsers[fg.Exe] {
					if s, ok := siteNow(fg, cfg.Rules); ok && (!s.Other || !hasRule(&cfg, fg.Exe, cats)) {
						app, label = s.Key, s.Label
					}
				}
				if label == "" {
					label = prettyExe(fg.Exe)
				}
				st.Add(now, app, label, 1)
				if r := BreakTick(&cfg, st, app, now); r != nil {
					notify("!break:"+r.ID, Tr("break_title", label), Tr("break_body", itoa(r.Break)))
				}
				// 👁 20-20-20: har 20 daqiqa uzluksiz ekranda — 20 soniya uzoqqa qarash
				if cfg.Eye {
					if now.Sub(eyeLast) > 2*time.Minute {
						eyeStart = now
					}
					eyeLast = now
					if now.Sub(eyeStart) >= 20*time.Minute {
						eyeStart = now
						notify("!eye", Tr("eye_title"), Tr("eye_body"))
					}
				}
				if app != lastApp {
					if t0, ok := lastActive[app]; !ok || now.Sub(t0) > 30*time.Second {
						st.AddOpen(now, app, label)
					}
					lastApp = app
				}
				lastActive[app] = now
			}
		} else {
			lastApp = ""
		}
		pomoTick(&cfg, &lastPomo, now)
		if d := now.Sub(saveT); d > 30*time.Second || d < 0 {
			saveT = now
			st.Prune(now)
			_ = st.Save()
		}
		if now.Second()%5 == 0 && mToday != nil {
			mToday.SetTitle(Tr("today") + FmtDur(st.TotalToday(now)))
			systray.SetTooltip(Tr("today_tip") + FmtDur(st.TotalToday(now)))
			fu, key := cfg.FocusUntil, "focus_left"
			if p := cfg.Pomo.At(now.UnixMilli()); p.On && fu <= now.UnixMilli() {
				if fu = p.End; !p.Work {
					key = "break_left"
				}
			}
			if left := (fu - now.UnixMilli()) / 1000; left > 0 {
				mFocus.SetTitle(Tr(key, itoa(int(left/60))+":"+pad2(int(left%60))))
				mFocus.Show()
			} else {
				mFocus.Hide()
			}
		}
	}
}

func pad2(n int) string {
	if n < 10 {
		return "0" + itoa(n)
	}
	return itoa(n)
}

// ---------- Bloklash ----------
func enforceLoop() {
	tick := time.NewTicker(2 * time.Second)
	self := selfExe()
	grace := newGraceBook()
	for range tick.C {
		now := Now()
		st.mu.Lock()
		cfg := st.Config
		st.mu.Unlock()
		procs := Processes()
		seen := map[uint32]bool{}
		for exe, pids := range procs {
			if exe == self || Protected[exe] {
				continue
			}
			v := Check(&cfg, st, exe, now)
			if v.Blocked {
				blockApp(grace, exe, pids, now, &cfg, v)
				continue
			}
			if lim := SessionLimit(&cfg, st, exe); lim > 0 {
				over := false
				for _, pid := range pids {
					seen[pid] = true
					t0, ok := sessions[pid]
					if !ok {
						sessions[pid] = now
						continue
					}
					over = over || now.Sub(t0) >= time.Duration(lim)*time.Minute
				}
				if over {
					grace.open[exe] = true // seans ruxsatli boshlangan — muhlat beriladi
					blockApp(grace, exe, pids, now, &cfg, Verdict{true, "session", nil})
					continue
				}
			}
			grace.allowed(exe)
		}
		grace.end(func(exe string) bool { return len(procs[exe]) > 0 })
		for pid := range sessions {
			if !seen[pid] {
				delete(sessions, pid)
			}
		}
		// 🎯 Fokusda "faqat ruxsat etilganlar": faol oyna ro'yxatda bo'lmasa — yig'iladi (dastur) yoki tab yopiladi (sayt)
		if fg, ok := GetForeground(); ok && fg.Exe != self && !noTrack[fg.Exe] && AllowBlocks(&cfg, st, fg.Exe, now) {
			allowEnforce(&cfg, fg, now)
		}
		// 🌬 Ongli ochish: ro'yxatdagi dastur ochilsa — yig'iladi, N soniyadan keyin "rostdan kerakmi?" so'raladi
		if fg, ok := GetForeground(); ok && !Browsers[fg.Exe] && IsMindful(&cfg, st, fg.Exe) {
			mindfulAsk(&cfg, fg, procs)
		}
		// 🔤 Taqiqlangan so'z sarlavhada (kalit so'z bloki) — tab yopiladi
		if fg, ok := GetForeground(); ok && Browsers[fg.Exe] && (cfg.Strict || cfg.PauseUntil <= now.UnixMilli()) {
			if k := KeywordHit(&cfg, fg.Title+" "+browserURL(fg)); k != "" {
				CloseTab()
				notify("kw:"+k, Tr("closed", "«"+k+"»"), Tr("r_keyword"))
				event(now, "site_block", "kw:"+k, k, "keyword")
				continue
			}
		}
		// Saytlar: faol brauzer tabi bloklangan saytda bo'lsa — tab yopiladi
		if fg, ok := GetForeground(); ok && Browsers[fg.Exe] {
			if s, ok := siteNow(fg, cfg.Rules); ok {
				if v := Check(&cfg, st, s.Key, now); v.Blocked {
					CloseTab()
					notify("site:"+s.Key, Tr("closed", s.Label), reasonText(v))
					event(now, "site_block", s.Key, s.Label, v.Reason)
				}
			}
		}
		for _, w := range WarnDue(&cfg, st, now) {
			lbl := w.Rule.Label
			if lbl == "" {
				lbl = w.Rule.App
			}
			if w.Pct > 0 {
				notify("warn:"+w.Rule.App, Tr("warn_pct_title", lbl, itoa(w.Pct)+"%"), Tr("warn_pct_body", FmtDur(w.Left)))
				event(now, "warn", w.Rule.App, lbl, "p"+itoa(w.Pct))
				continue
			}
			notify("warn:"+w.Rule.App, Tr("warn_title", lbl, FmtDur(w.Left)), Tr("warn_body"))
			event(now, "warn", w.Rule.App, lbl, "daily")
		}
	}
}

// blockApp — bloklangan dastur: avval "ishingizni saqlang" (muhlat), keyin yumshoq yopish, javob bo'lmasa — majburan.
func blockApp(g *graceBook, exe string, pids []uint32, now time.Time, cfg *Config, v Verdict) {
	sec := cfg.GraceSec()
	switch g.blocked(exe, now, sec) {
	case actWarn:
		notify("!grace:"+exe, Tr("grace_title", niceName(exe), itoa(sec)), Tr("grace_body", reasonText(v)))
	case actClose:
		for _, pid := range pids {
			CloseSoft(pid)
		}
		notify("kill:"+exe, Tr("closed", niceName(exe)), reasonText(v))
		event(now, "block", exe, niceName(exe), v.Reason)
	case actKill:
		for _, pid := range pids {
			_ = Kill(pid)
		}
	}
}

// pomoTick — 🍅 ish va tanaffus almashganda xabar.
func pomoTick(cfg *Config, last *PomoPhase, now time.Time) {
	p := cfg.Pomo.At(now.UnixMilli())
	prev := *last
	*last = p
	if p == prev || (!prev.On && !p.On) {
		return
	}
	min := itoa(int((p.End - now.UnixMilli() + 59999) / 60000))
	switch {
	case p.On && p.Work:
		notify("!pomo:w"+itoa(p.Round), Tr("pomo_work", min), Tr("pomo_round", itoa(p.Round), itoa(cfg.Pomo.Rounds)))
	case p.On:
		notify("!pomo:b"+itoa(p.Round), Tr("pomo_break", min), Tr("pomo_break_body"))
	case cfg.Pomo != nil && cfg.Pomo.Start > 0 && now.UnixMilli() >= prev.End:
		notify("!pomo:end", Tr("pomo_end"), Tr("pomo_end_body"))
	}
}

// friendNotes — 👥 yangi do'stlik so'rovlari haqida bir martadan xabar.
func friendNotes(list []FriendReq) {
	st.mu.Lock()
	old := map[string]bool{}
	for _, id := range st.SeenReqs {
		old[id] = true
	}
	ids := make([]string, 0, len(list))
	var fresh []FriendReq
	for _, r := range list {
		ids = append(ids, r.ID)
		if !old[r.ID] {
			fresh = append(fresh, r)
		}
	}
	st.SeenReqs = ids
	st.mu.Unlock()
	for _, r := range fresh {
		notify("!friend:"+r.ID, Tr("friend_title", r.Name), Tr("friend_body"))
	}
}

// allowEnforce — oq ro'yxatdan tashqari faol oyna: sayt bo'lsa tab yopiladi, dastur bo'lsa oyna yig'iladi.
func allowEnforce(cfg *Config, fg Foreground, now time.Time) {
	if Browsers[fg.Exe] {
		sitesAllowed := false
		for _, f := range cfg.AllowApps {
			if strings.HasPrefix(f.App, "site:") {
				sitesAllowed = true
			}
		}
		if s, ok := siteNow(fg, cfg.Rules); ok && !Allowed(cfg, st, s.Key) && (sitesAllowed || !Allowed(cfg, st, fg.Exe)) {
			CloseTab()
			notify("allow:"+s.Key, Tr("closed", s.Label), Tr("r_allow"))
			event(now, "site_block", s.Key, s.Label, "allow")
			return
		}
		if sitesAllowed || Allowed(cfg, st, fg.Exe) {
			return // ruxsat etilgan sayt yoki aniqlanmagan sahifa — kengaytma tekshiradi
		}
	}
	Minimize(fg.HWND)
	notify("allow:"+fg.Exe, Tr("minimized", niceName(fg.Exe)), Tr("r_allow"))
	event(now, "block", fg.Exe, niceName(fg.Exe), "allow")
}

var (
	mindMu    sync.Mutex
	mindGrant = map[string]time.Time{} // "Ha" deyilgan ilovalar: qachongacha ruxsat
	mindAsk   = map[string]bool{}
)

// mindfulAsk — ongli ochish: oyna yig'iladi, kutish vaqtidan keyin savol; "Ha" — N daqiqa ruxsat, "Yo'q" — yopiladi.
func mindfulAsk(cfg *Config, fg Foreground, procs map[string][]uint32) {
	mindMu.Lock()
	if Now().Before(mindGrant[fg.Exe]) {
		mindMu.Unlock()
		return
	}
	if mindAsk[fg.Exe] {
		mindMu.Unlock()
		Minimize(fg.HWND) // savol kutilayotganda qayta ochilsa — yana yig'iladi
		return
	}
	mindAsk[fg.Exe] = true
	mindMu.Unlock()
	wait, mins := cfg.MindfulSec, cfg.MindfulMin
	if wait <= 0 || wait > 60 {
		wait = 10
	}
	if mins <= 0 || mins > 240 {
		mins = 15
	}
	name, hwnd, exe := niceName(fg.Exe), fg.HWND, fg.Exe
	Minimize(hwnd)
	notify("!mind:"+exe, Tr("mind_title"), Tr("mind_wait", itoa(wait)))
	go func() {
		time.Sleep(time.Duration(wait) * time.Second)
		yes := MessageBox("FocusGate", Tr("mind_q", name, FmtDur(mins*60)), 0x04|0x20) == 6
		mindMu.Lock()
		if yes {
			mindGrant[exe] = Now().Add(time.Duration(mins) * time.Minute)
		}
		delete(mindAsk, exe)
		mindMu.Unlock()
		if yes {
			Restore(hwnd)
			return
		}
		for _, pid := range Processes()[exe] {
			_ = Kill(pid)
		}
		event(Now(), "block", exe, name, "mindful")
	}()
}

// deviceName — "Windows · KOMPYUTER · foydalanuvchi" (Linux'da "Linux · …"): har bir foydalanuvchi alohida qurilma
func deviceName() string {
	host, _ := os.Hostname()
	host = strings.TrimSuffix(host, ".local") // macOS
	name := osLabel + " · " + host
	if u := strings.TrimSpace(os.Getenv(userEnv)); u != "" && !strings.EqualFold(u, host) {
		name += " · " + u
	}
	return name
}

func niceName(exe string) string {
	st.mu.Lock()
	defer st.mu.Unlock()
	if u := st.Usage[DayKey(Now())][exe]; u != nil && u.Label != "" {
		return u.Label
	}
	return prettyExe(exe)
}

// ---------- Sinxronlash ----------
var syncMu sync.Mutex

// doSync — true: sinxronlash muvaffaqiyatli (yoki hali ulanmagan — qilinadigan ish yo'q).
// false: tarmoq/server xatosi — syncLoop buni ko'rib, keyingi odatdagi 30s o'rniga tezroq qayta urinadi.
var lastCrash *Crash // oldingi yiqilish; faqat bir marta yuboriladi

func doSync() bool {
	syncMu.Lock()
	defer syncMu.Unlock()
	st.mu.Lock()
	tok := st.Token
	st.mu.Unlock()
	if tok == "" {
		return true
	}
	// O'rnatilgan dasturlar ro'yxati — 6 soatda bir marta (yoki birinchi sinxronlashda)
	var apps []InstalledApp
	st.mu.Lock()
	needApps := time.Now().Unix()-st.AppsSentAt > 6*3600
	st.mu.Unlock()
	if needApps {
		apps = ScanApps()
	}
	events := st.TakeEvents()
	st.mu.Lock()
	seen := st.ResetSeen
	st.mu.Unlock()
	sent := bootMs()
	res, err := Sync(tok, deviceName(), seen, st.Rows(Now()), apps, events, lastCrash)
	if err != nil {
		st.ReturnEvents(events)
	} else {
		lastCrash = nil
	}
	if err == ErrUnauthorized {
		// Saytda "Uzish" bosildi (yoki qurilma o'chirildi) — eski qoidalar bilan bloklashda davom etmaymiz
		st.mu.Lock()
		st.Token = ""
		st.DeviceID = ""
		st.Config = Config{}
		st.mu.Unlock()
		_ = st.Save()
		setStatus(Tr("unpaired"))
		mPair.SetTitle(Tr("pair"))
		mPair.Show()
		deskState()
		return true
	}
	if err != nil {
		setStatus(Tr("offline"))
		return false
	}
	clock.set(res.Now, sent+(bootMs()-sent)/2) // server vaqti — kompyuter soatidan mustaqil
	friendNotes(res.Friends)
	if st.ApplyReset(res.Config.StatsResetAt) {
		_ = st.Save() // saytda statistika tozalandi — bu kompyuterdagi hisob ham noldan
	}
	if SetLang(res.Config.Lang) {
		applyMenuLang()
	}
	st.mu.Lock()
	if apps != nil {
		st.AppsSentAt = time.Now().Unix()
	}
	pause := st.Config.PauseUntil
	st.Config = res.Config
	if res.Config.PauseUntil < pause { // lokal pauza saqlanadi
		st.Config.PauseUntil = pause
	}
	if res.Device.Name != "" {
		st.DeviceName = res.Device.Name
	}
	if res.Device.ID != "" {
		st.DeviceID = res.Device.ID
	}
	name := st.DeviceName
	cmd := st.Config.Cmd
	run := cmd != nil && cmd.ID != "" && cmd.ID != st.LastCmd && Now().UnixMilli()-cmd.At < 3600*1000
	if cmd != nil && cmd.ID != "" {
		st.LastCmd = cmd.ID // eski buyruq yangi o'rnatilganda bajarilmasin
	}
	st.mu.Unlock()
	setStatus(Tr("connected_st", name))
	// 🔄 Saytdan masofaviy buyruq: yangilash yoki qayta ishga tushirish
	if run {
		_ = st.Save()
		switch cmd.Act {
		case "update":
			go func() {
				if CheckUpdate() {
					systray.Quit()
				}
			}()
		case "restart":
			go func() {
				if launch(exePath, "--background", "--updated") == nil {
					systray.Quit()
				}
			}()
		}
	}
	return true
}

func syncLoop() {
	time.Sleep(3 * time.Second)
	fails := 0
	for {
		if doSync() {
			fails = 0
			// fokus boshlanishini tezroq sezish uchun tez-tez so'raymiz
			time.Sleep(30 * time.Second)
		} else {
			// 🔁 Qisqa tarmoq uzilishi — keyingi odatdagi 30s'ni kutib o'tirmasdan tezroq qayta
			// urinamiz (uzoq muddatli uzilishda cheksiz tez urinmasin deb — ko'pi bilan 3 marta).
			fails++
			if fails <= 3 {
				time.Sleep(5 * time.Second)
			} else {
				time.Sleep(30 * time.Second)
			}
		}
	}
}

// updateLoop — 1 daqiqadan keyin va har 6 soatda yangi versiyani tekshiradi.
func updateLoop() {
	time.Sleep(time.Minute)
	for {
		if debGone() || (!windowOpen() && CheckUpdate()) { // oyna ochiq turganda uni yopib yubormaymiz
			systray.Quit()
			return
		}
		time.Sleep(time.Hour)
	}
}

// killOthers — boshqa barcha FocusGate jarayonlarini to'xtatadi (o'zidan tashqari) va ular yopilishini kutadi.
func killOthers() {
	self := uint32(os.Getpid())
	mine := selfExe()
	killed := false
	for exe, pids := range Processes() {
		if exe != "focusgate.exe" && exe != mine && !strings.HasPrefix(exe, "focusgate") {
			continue
		}
		for _, pid := range pids {
			// LevelUpDay'ning o'z agenti alohida dastur (nomi bir xil) — unga tegmaymiz
			if pid != self && !strings.Contains(strings.ToLower(processPath(pid)), "levelupday") {
				_ = Kill(pid)
				killed = true
			}
		}
	}
	if killed {
		time.Sleep(1500 * time.Millisecond)
	}
}

// restartFresh — eski nusxalarni to'xtatib, o'rnatilgan (yoki shu) nusxani qayta ishga tushiradi.
func restartFresh() {
	killOthers()
	target := exePath
	if dst := installedPath(); dst != "" && !strings.EqualFold(filepath.Clean(exePath), filepath.Clean(dst)) {
		_ = os.MkdirAll(filepath.Dir(dst), 0o755)
		for i := 0; i < 6; i++ {
			if installFile(exePath, dst) == nil {
				_ = SetAutostart(true, dst)
				target = dst
				break
			}
			time.Sleep(500 * time.Millisecond)
		}
	}
	_ = launch(target, "--first-run")
}

// event — hodisani navbatga qo'yadi va 4 soniyadan keyin sinxronlaydi (Telegram xabari tez kelsin).
var eventSyncPending bool
var eventMu sync.Mutex

func event(t time.Time, kind, app, label, reason string) {
	if !st.AddEvent(t, kind, app, label, reason) {
		return
	}
	eventMu.Lock()
	if eventSyncPending {
		eventMu.Unlock()
		return
	}
	eventSyncPending = true
	eventMu.Unlock()
	go func() {
		time.Sleep(4 * time.Second)
		eventMu.Lock()
		eventSyncPending = false
		eventMu.Unlock()
		doSync()
	}()
}

// applyMenuLang — til o'zgarganda tray menyusini qayta yozadi.
func applyMenuLang() {
	if mOpen == nil {
		return
	}
	mOpen.SetTitle(Tr("open"))
	mOpen.SetTooltip(Tr("open_tip"))
	pairMu.Lock()
	c := pairCode
	pairMu.Unlock()
	st.mu.Lock()
	hasTok := st.Token != ""
	st.mu.Unlock()
	if c != "" {
		mPair.SetTitle(Tr("pair_confirm", c))
	} else if hasTok {
		mPair.SetTitle(Tr("repair"))
	} else {
		mPair.SetTitle(Tr("pair"))
	}
	mAuto.SetTitle(Tr("autostart"))
	mPause.SetTitle(Tr("pause"))
	mPause.SetTooltip(Tr("pause_tip"))
	mQuit.SetTitle(Tr("quit"))
}
