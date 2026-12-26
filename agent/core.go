// FocusGate agent yadrosi: foydalanish hisobi, qoidalar (limitlar) va holatni saqlash.
// Bu fayl platformaga bog'liq emas — Linux'da ham test qilinadi (core_test.go).
package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

// ---------- Sayt'dan keladigan sozlamalar (fg_config.config) ----------
type Rule struct {
	Away    *Away          `json:"away"`
	ID      string         `json:"id"`
	App     string         `json:"app"`   // "discord.exe" yoki "site:youtube"
	Label   string         `json:"label"` // ko'rinadigan nom
	Kind    string         `json:"kind"`  // daily | always | schedule | session
	Minutes int            `json:"minutes"`
	Days    []int          `json:"days"` // 1=Du ... 7=Ya (schedule uchun; bo'sh — har kuni)
	From    string         `json:"from"` // "09:00"
	To      string         `json:"to"`   // "18:00"
	On      bool           `json:"on"`
	PerDay  map[string]int `json:"perDay"` // kunlik limit hafta kuni bo'yicha: "1".."7" → daqiqa (yo'q — Minutes)
	Devs    []string       `json:"devs"`   // qaysi qurilmalarda (fg_devices.id); bo'sh — hammasida
	Ranges  []Win          `json:"ranges"` // jadval: qo'shimcha vaqt oraliqlari (09–12 va 14–18)
	Skip    string         `json:"skip"`   // "2026-10-21" — shu kuni qoida ishlamaydi ("bugun uchun o'chirish")
	Extra   *Extra         `json:"extra"`  // tangaga sotib olingan qo'shimcha daqiqalar (faqat o'sha kuni)
	WarnAt  []int          `json:"warnAt"` // shu limit uchun ogohlantirish foizlari (bo'sh — umumiy)
	Break   int            `json:"break"`  // kind=break: Minutes uzluksiz ishlatilgach — shuncha daqiqa tanaffus
}

type Win struct {
	From string `json:"from"`
	To   string `json:"to"`
}

type Extra struct {
	Day string `json:"day"`
	Min int    `json:"min"`
}

// Over — server hisoblagan bloklar (haftalik limit, ochilishlar soni, umumiy ekran vaqti — barcha qurilmalar bo'yicha)
type Over struct {
	App    string `json:"app"`
	Reason string `json:"reason"`
	Label  string `json:"label"`
}

// Plan — takrorlanadigan fokus: kunlar, boshlanish vaqti, davomiyligi
type Cmd struct {
	ID  string `json:"id"`
	Act string `json:"act"`
	At  int64  `json:"at"` // ms
}

// QuietNow — tungi jim rejim hozir yoqilganmi
func QuietNow(cfg *Config, t time.Time) bool {
	return cfg.Quiet != nil && cfg.Quiet.From != cfg.Quiet.To && inWindow(nil, cfg.Quiet.From, cfg.Quiet.To, t)
}

type Plan struct {
	Days []int  `json:"days"`
	At   string `json:"at"`
	Min  int    `json:"min"`
	On   bool   `json:"on"`
}

// forDevice — qoida shu qurilmada ishlaydimi (ID hali noma'lum bo'lsa — ishlaydi, xavfsizroq)
func (r *Rule) forDevice(me string) bool {
	if len(r.Devs) == 0 || me == "" {
		return true
	}
	for _, d := range r.Devs {
		if d == me {
			return true
		}
	}
	return false
}

func (s *State) devID() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.DeviceID
}

// Mode — "Ish", "Uyqu", "Imtihon" kabi rejim: yoqilganda (yoki jadval vaqtida) ro'yxatdagilar bloklanadi.
// Away — shu qoida bo'yicha bugun boshqa qurilmalarda (telefon, ikkinchi kompyuter) ketgan vaqt. Serverdan (awayOf).
type Away struct {
	Day string `json:"day"`
	Sec int    `json:"sec"`
}

func (a *Away) at(t time.Time) int {
	if a == nil || a.Day != DayKey(t) {
		return 0
	}
	return a.Sec
}

type Mode struct {
	ID    string     `json:"id"`
	Name  string     `json:"name"`
	Apps  []FocusApp `json:"apps"`
	On    bool       `json:"on"`
	Sched bool       `json:"sched"`
	Allow bool       `json:"allow"` // oq ro'yxat rejimi: yoqilganda faqat Apps ishlaydi
	Days  []int      `json:"days"`
	From  string     `json:"from"`
	To    string     `json:"to"`
}

type FocusApp struct {
	App   string `json:"app"`
	Label string `json:"label"`
	On    bool   `json:"on"`
}

type Config struct {
	Track        *bool             `json:"track"`
	Strict       bool              `json:"strict"`
	Notif        *bool             `json:"notif"`
	Rules        []Rule            `json:"rules"`
	FocusApps    []FocusApp        `json:"focusApps"`
	FocusUntil   int64             `json:"focusUntil"` // ms
	Cats         map[string]string `json:"cats"`
	Modes        []Mode            `json:"modes"`
	AllowOnly    bool              `json:"allowOnly"` // fokus paytida faqat AllowApps ishlaydi
	AllowApps    []FocusApp        `json:"allowApps"`
	Mindful      []FocusApp        `json:"mindful"`      // ochishdan oldin "rostdan kerakmi?" so'raladi
	MindfulMin   int               `json:"mindfulMin"`   // "Ha" desa — necha daqiqa ruxsat (standart 15)
	MindfulSec   int               `json:"mindfulSec"`   // savoldan oldin kutish (standart 10 s)
	WarnAt       []int             `json:"warnAt"`       // qo'shimcha ogohlantirish: limitning 50%, 80% ...
	StatsResetAt int64             `json:"statsResetAt"` // saytda "statistikani tozalash" bosilgan vaqt (ms)
	DayStart     int               `json:"dayStart"`     // limitlar shu soatda yangilanadi (0–6; 0 — yarim tunda)
	Over         []Over            `json:"over"`         // serverdan
	Keywords     []string          `json:"keywords"`     // sarlavha/manzilda shu so'z bo'lsa — tab yopiladi
	FocusPlans   []Plan            `json:"focusPlans"`   // takrorlanadigan fokus
	Eye          bool              `json:"eye"`          // 20-20-20 eslatmasi
	Quiet        *Win              `json:"quiet"`        // tungi jim rejim: shu oraliqda bildirishnoma chiqmaydi
	NotifBlock   *bool             `json:"notifBlock"`   // bloklanganda xabar (standart — ha)
	NotifWarn    *bool             `json:"notifWarn"`    // limit ogohlantirishi (standart — ha)
	Grace        *int              `json:"grace"`        // yopishdan oldin "ishingizni saqlang" muhlati (soniya; standart 30, 0 — darhol)
	Pomo         *Pomo             `json:"pomo"`         // 🍅 ish/tanaffus navbati
	CalEvents    []CalEvent        `json:"calEvents"`    // 📅 serverdan: kalendardagi yaqin tadbirlar
	Cmd          *Cmd              `json:"cmd"`          // saytdan buyruq: update | restart
	Ads          *AdsCfg           `json:"ads"`          // 🚫 reklama bloki
	Lang         string            `json:"lang"`         // FocusGate'da tanlangan til: uz | en | ru // foydalanuvchi o'zgartirgan kategoriyalar: ilova → kategoriya
}

func (c *Config) TrackOn() bool { return c.Track == nil || *c.Track }
func (c *Config) NotifOn() bool { return c.Notif == nil || *c.Notif }

// ---------- Foydalanish hisobi ----------
type AppUsage struct {
	Label string  `json:"label"`
	Sec   int     `json:"s"`
	Hours [24]int `json:"h"`
	Opens int     `json:"o"`  // necha marta ochilgan (boshqa ilovadan o'tilgan)
	OH    [24]int `json:"oh"` // ochilishlar soatlar bo'yicha
}

type State struct {
	Token      string                          `json:"token"`
	DeviceID   string                          `json:"deviceId"` // serverdagi fg_devices.id (kengaytma shu kompyuterga bog'lanishi uchun)
	DeviceName string                          `json:"deviceName"`
	Usage      map[string]map[string]*AppUsage `json:"usage"` // kun → ilova → hisob
	Config     Config                          `json:"config"`
	Warned     map[string]bool                 `json:"warned"`     // "kun|qoida" — ogohlantirish yuborilgan
	AppsSentAt int64                           `json:"appsSentAt"` // dasturlar ro'yxati oxirgi marta yuborilgan (unix s)
	Events     []Event                         `json:"events"`     // serverga hali yuborilmagan hodisalar
	AppCats    map[string]string               `json:"appCats"`    // skanerda aniqlangan kategoriyalar (o'rnatilgan papka bo'yicha)
	ResetSeen  int64                           `json:"resetSeen"`  // qaysi tozalashgacha mahalliy hisob o'chirilgan (ms)
	LastCmd    string                          `json:"lastCmd"`    // saytdan kelgan oxirgi bajarilgan buyruq (cfg.cmd.id)
	LastNow    int64                           `json:"lastNow"`    // oxirgi ishonchli vaqt (ms): soat orqaga surilsa ham hisob orqaga ketmaydi
	SeenReqs   []string                        `json:"seenReqs"`   // xabari ko'rsatilgan do'stlik so'rovlari
	Ads        AdsStat                         `json:"ads"`        // to'silgan reklama hisobi
	lastEvent  map[string]time.Time
	mu         sync.Mutex
}

func NewState() *State {
	return &State{Usage: map[string]map[string]*AppUsage{}, Warned: map[string]bool{}}
}

func DayKey(t time.Time) string { return t.Format("2006-01-02") }

// Add — ilovaga sekund qo'shadi.
func (s *State) Add(t time.Time, app, label string, sec int) {
	s.mu.Lock()
	defer s.mu.Unlock()
	d := DayKey(t)
	if s.Usage[d] == nil {
		s.Usage[d] = map[string]*AppUsage{}
	}
	u := s.Usage[d][app]
	if u == nil {
		u = &AppUsage{}
		s.Usage[d][app] = u
	}
	if label != "" {
		u.Label = label
	}
	u.Sec += sec
	u.Hours[t.Hour()] += sec
}

// AddOpen — ilova ochilganini (seans boshlanganini) sanaydi.
func (s *State) AddOpen(t time.Time, app, label string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	d := DayKey(t)
	if s.Usage[d] == nil {
		s.Usage[d] = map[string]*AppUsage{}
	}
	u := s.Usage[d][app]
	if u == nil {
		u = &AppUsage{}
		s.Usage[d][app] = u
	}
	if label != "" && u.Label == "" {
		u.Label = label
	}
	u.Opens++
	u.OH[t.Hour()]++
}

func (s *State) Seconds(t time.Time, app string) int {
	s.mu.Lock()
	defer s.mu.Unlock()
	if u := s.Usage[DayKey(t)][app]; u != nil {
		return u.Sec
	}
	return 0
}

func (s *State) TotalToday(t time.Time) int {
	s.mu.Lock()
	defer s.mu.Unlock()
	n := 0
	for _, u := range s.Usage[DayKey(t)] {
		n += u.Sec
	}
	return n
}

// ApplyReset — saytda statistika tozalangan bo'lsa (statsResetAt yangiroq), mahalliy hisob ham o'chiriladi.
func (s *State) ApplyReset(at int64) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	if at <= s.ResetSeen {
		return false
	}
	s.Usage = map[string]map[string]*AppUsage{}
	s.Warned = map[string]bool{}
	s.Events = nil
	s.ResetSeen = at
	return true
}

// Prune — 4 kundan eski hisoblarni o'chiradi.
func (s *State) Prune(t time.Time) {
	s.mu.Lock()
	defer s.mu.Unlock()
	keep := map[string]bool{}
	for i := 0; i < 4; i++ {
		keep[DayKey(t.AddDate(0, 0, -i))] = true
	}
	for d := range s.Usage {
		if !keep[d] {
			delete(s.Usage, d)
		}
	}
	for k := range s.Warned {
		if !keep[strings.SplitN(k, "|", 2)[0]] {
			delete(s.Warned, k)
		}
	}
}

type UsageRow struct {
	Day       string `json:"day"`
	App       string `json:"app"`
	Label     string `json:"label"`
	Seconds   int    `json:"seconds"`
	Hours     []int  `json:"hours"`
	Opens     int    `json:"opens"`
	OpenHours []int  `json:"open_hours"`
}

// Rows — serverga yuboriladigan qatorlar (bugun va kecha).
func (s *State) Rows(t time.Time) []UsageRow {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out []UsageRow
	for _, d := range []string{DayKey(t), DayKey(t.AddDate(0, 0, -1))} {
		apps := make([]string, 0, len(s.Usage[d]))
		for a := range s.Usage[d] {
			apps = append(apps, a)
		}
		sort.Strings(apps)
		for _, a := range apps {
			u := s.Usage[d][a]
			if u.Sec < 1 {
				continue
			}
			out = append(out, UsageRow{Day: d, App: a, Label: u.Label, Seconds: u.Sec, Hours: u.Hours[:], Opens: u.Opens, OpenHours: u.OH[:]})
		}
	}
	return out
}

func configDir() string {
	dir, err := os.UserConfigDir() // %APPDATA%
	if err != nil {
		return "."
	}
	return dir
}

func statePath() string { return filepath.Join(configDir(), "FocusGate", "state.json") }

func (s *State) Save() error {
	now := Now().UnixMilli()
	s.mu.Lock()
	s.LastNow = now
	b, err := json.MarshalIndent(s, "", " ")
	s.mu.Unlock()
	if err != nil {
		return err
	}
	p := statePath()
	_ = os.MkdirAll(filepath.Dir(p), 0o700)
	tmp := p + ".tmp"
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, p)
}

func LoadState() *State {
	s := NewState()
	b, err := os.ReadFile(statePath())
	if err == nil {
		_ = json.Unmarshal(b, s)
	}
	if s.Usage == nil {
		s.Usage = map[string]map[string]*AppUsage{}
	}
	if s.Warned == nil {
		s.Warned = map[string]bool{}
	}
	return s
}

// ---------- Saytlar: brauzer oynasi sarlavhasidan aniqlanadi ----------
var Browsers = map[string]bool{
	"chrome.exe": true, "msedge.exe": true, "firefox.exe": true, "brave.exe": true, "opera.exe": true,
	"opera_gx.exe": true, "vivaldi.exe": true, "browser.exe": true, "arc.exe": true, "yandex.exe": true,
}

type Site struct {
	Key, Label, Match string
	Other             bool // mashhur ham, qoidada ham yo'q sayt (faqat manzildan aniqlanadi)
}

// KnownSites — sarlavhada qidiriladigan so'zlar (kichik harf).
var KnownSites = []Site{
	{Key: "site:youtube", Label: "YouTube", Match: "youtube"},
	{Key: "site:instagram", Label: "Instagram", Match: "instagram"},
	{Key: "site:tiktok", Label: "TikTok", Match: "tiktok"},
	{Key: "site:facebook", Label: "Facebook", Match: "facebook"},
	{Key: "site:x", Label: "X (Twitter)", Match: " / x"},
	{Key: "site:twitter", Label: "Twitter", Match: "twitter"},
	{Key: "site:reddit", Label: "Reddit", Match: "reddit"},
	{Key: "site:twitch", Label: "Twitch", Match: "twitch"},
	{Key: "site:netflix", Label: "Netflix", Match: "netflix"},
	{Key: "site:vk", Label: "VK", Match: "вконтакте"},
	{Key: "site:telegram", Label: "Telegram Web", Match: "telegram web"},
	{Key: "site:discord", Label: "Discord (web)", Match: "discord"},
	{Key: "site:pinterest", Label: "Pinterest", Match: "pinterest"},
	{Key: "site:kinopoisk", Label: "Кинопоиск", Match: "кинопоиск"},
}

// SiteOf — brauzer sarlavhasi qaysi saytga tegishli (qo'shimcha: foydalanuvchi qo'shgan "site:..." qoidalari).
func SiteOf(title string, extra []Rule) (Site, bool) {
	t := strings.ToLower(title)
	for _, r := range extra {
		if strings.HasPrefix(r.App, "site:") {
			kw := strings.TrimPrefix(r.App, "site:")
			lbl := r.Label
			if lbl == "" {
				lbl = kw
			}
			// Sarlavhada odatda domen emas, sayt nomi bo'ladi ("Kun.uz — …", "… · GitHub") — nom bo'yicha ham qidiriladi
			name := strings.ToLower(strings.TrimSpace(r.Label))
			if kw != "" && (strings.Contains(t, kw) || (strings.Contains(kw, ".") && len([]rune(name)) >= 4 && strings.Contains(t, name))) {
				return Site{Key: r.App, Label: lbl, Match: kw}, true
			}
		}
	}
	for _, s := range KnownSites {
		if strings.Contains(t, s.Match) {
			return s, true
		}
	}
	return Site{}, false
}

// ---------- Qoidalar ----------
// Protected — hech qachon yopilmaydigan tizim jarayonlari.
var Protected = map[string]bool{
	"explorer.exe": true, "system": true, "svchost.exe": true, "winlogon.exe": true, "csrss.exe": true,
	"dwm.exe": true, "lsass.exe": true, "services.exe": true, "smss.exe": true, "wininit.exe": true,
	"taskmgr.exe": true, "conhost.exe": true, "runtimebroker.exe": true, "searchhost.exe": true,
	"startmenuexperiencehost.exe": true, "shellexperiencehost.exe": true, "sihost.exe": true,
	"ctfmon.exe": true, "fontdrvhost.exe": true, "focusgate.exe": true, "applicationframehost.exe": true,
}

type Verdict struct {
	Blocked bool
	Reason  string // "daily" | "always" | "schedule" | "focus" | "session" | "mode" | "allow"
	Rule    *Rule
}

func hm(s string) int {
	var h, m int
	if len(s) >= 4 {
		p := strings.SplitN(s, ":", 2)
		if len(p) == 2 {
			for _, c := range p[0] {
				h = h*10 + int(c-'0')
			}
			for _, c := range p[1] {
				m = m*10 + int(c-'0')
			}
		}
	}
	return h*60 + m
}

func weekday(t time.Time) int {
	wd := int(t.Weekday())
	if wd == 0 {
		wd = 7
	}
	return wd
}

func inSchedule(r *Rule, t time.Time) bool { return inWindow(r.Days, r.From, r.To, t) }

func inWindow(days []int, fromS, toS string, t time.Time) bool {
	wd := weekday(t)
	if len(days) > 0 {
		ok := false
		for _, d := range days {
			if d == wd {
				ok = true
			}
		}
		if !ok {
			return false
		}
	}
	from, to, now := hm(fromS), hm(toS), t.Hour()*60+t.Minute()
	if from == to {
		return true
	}
	if from < to {
		return now >= from && now < to
	}
	return now >= from || now < to // tun bo'yi (22:00–06:00)
}

// RuleMinutes — kunlik limit bugun necha daqiqa (hafta kuni bo'yicha alohida bo'lishi mumkin).
func RuleMinutes(r *Rule, t time.Time) int {
	m := r.Minutes
	if r.PerDay != nil {
		if v, ok := r.PerDay[itoa(weekday(t))]; ok {
			m = v
		}
	}
	if r.Extra != nil && r.Extra.Day == DayKey(t) && m > 0 {
		m += r.Extra.Min
	}
	return m
}

// inRule — jadval qoidasi hozir ishlayaptimi (asosiy oraliq yoki qo'shimchalaridan biri)
func inRule(r *Rule, t time.Time) bool {
	if inSchedule(r, t) {
		return true
	}
	for _, w := range r.Ranges {
		if inWindow(r.Days, w.From, w.To, t) {
			return true
		}
	}
	return false
}

// planOn — takrorlanadigan fokus rejasi hozir davom etyaptimi
func planOn(cfg *Config, t time.Time) bool {
	for _, p := range cfg.FocusPlans {
		if p.On && p.Min > 0 && p.Min < 24*60 {
			s := hm(p.At)
			if inWindow(p.Days, p.At, itoa((s+p.Min)/60%24)+":"+pad2s((s+p.Min)%60), t) {
				return true
			}
		}
	}
	return false
}

func pad2s(n int) string {
	if n < 10 {
		return "0" + itoa(n)
	}
	return itoa(n)
}

// KeywordHit — brauzer sarlavhasida taqiqlangan so'z bormi
func KeywordHit(cfg *Config, title string) string {
	t := strings.ToLower(title)
	for _, k := range cfg.Keywords {
		k = strings.ToLower(strings.TrimSpace(k))
		if len(k) >= 3 && strings.Contains(t, k) {
			return k
		}
	}
	return ""
}

// ModeActive — rejim hozir yoqilganmi (qo'lda yoki jadval bo'yicha).
func ModeActive(m *Mode, t time.Time) bool {
	return m.On || (m.Sched && inWindow(m.Days, m.From, m.To, t))
}

// FocusOn — fokus sessiyasi davom etmoqdami.
func FocusOn(cfg *Config, t time.Time) bool {
	ms := t.UnixMilli()
	return cfg.FocusUntil > ms || cfg.Pomo.At(ms).Work || planOn(cfg, t) || calOn(cfg, ms)
}

// Allowed — "faqat ruxsat etilganlar" fokus rejimida ilova ruxsat etilganmi.
func Allowed(cfg *Config, st *State, app string) bool {
	if Protected[app] || strings.HasPrefix(app, "focusgate") {
		return true
	}
	for _, f := range cfg.AllowApps {
		if matchApp(cfg, st, f.App, app) {
			return true
		}
	}
	return false
}

// AllowBlocks — fokusdagi oq ro'yxat rejimida shu ilova to'xtatilishi kerakmi.
func AllowBlocks(cfg *Config, st *State, app string, t time.Time) bool {
	if Protected[app] || strings.HasPrefix(app, "focusgate") {
		return false
	}
	// Oq ro'yxat rejimi (jadval bo'yicha ham): faqat shu rejimdagi ilovalar ishlaydi
	for i := range cfg.Modes {
		m := &cfg.Modes[i]
		if !m.Allow || !ModeActive(m, t) {
			continue
		}
		ok := false
		for _, f := range m.Apps {
			if matchApp(cfg, st, f.App, app) {
				ok = true
			}
		}
		if !ok {
			return true
		}
	}
	if !cfg.AllowOnly || !FocusOn(cfg, t) {
		return false
	}
	return !Allowed(cfg, st, app)
}

// IsMindful — ochishdan oldin "rostdan kerakmi?" so'raladigan ilova.
func IsMindful(cfg *Config, st *State, app string) bool {
	for _, f := range cfg.Mindful {
		if f.On && matchApp(cfg, st, f.App, app) {
			return true
		}
	}
	return false
}

// Check — ilova (exe yoki site:...) hozir bloklanganmi?
func Check(cfg *Config, st *State, app string, t time.Time) Verdict {
	if Protected[app] {
		return Verdict{}
	}
	if FocusOn(cfg, t) {
		for _, f := range cfg.FocusApps {
			if f.On && matchApp(cfg, st, f.App, app) {
				return Verdict{true, "focus", nil}
			}
		}
	}
	for i := range cfg.Modes {
		m := &cfg.Modes[i]
		if m.Allow || !ModeActive(m, t) {
			continue
		}
		for _, f := range m.Apps {
			if matchApp(cfg, st, f.App, app) {
				return Verdict{true, "mode", &Rule{Label: m.Name}}
			}
		}
	}
	for i := range cfg.Over {
		o := &cfg.Over[i]
		if matchApp(cfg, st, o.App, app) {
			return Verdict{true, o.Reason, &Rule{App: o.App, Label: o.Label}}
		}
	}
	me, today := st.devID(), DayKey(t)
	for i := range cfg.Rules {
		r := &cfg.Rules[i]
		if !r.On || r.Skip == today || !r.forDevice(me) || !matchApp(cfg, st, r.App, app) {
			continue
		}
		switch r.Kind {
		case "always":
			return Verdict{true, "always", r}
		case "schedule":
			if inRule(r, t) {
				return Verdict{true, "schedule", r}
			}
		case "break":
			if st.breakUntil(r.ID).After(t) {
				return Verdict{true, "break", r}
			}
		case "daily":
			if m := RuleMinutes(r, t); m > 0 && usedFor(cfg, st, r.App, t)+r.Away.at(t) >= m*60 {
				return Verdict{true, "daily", r}
			}
		}
	}
	return Verdict{}
}

// SessionLimit — "session" turidagi qoida bo'lsa, bir ochilishga ruxsat etilgan daqiqalar.
func SessionLimit(cfg *Config, st *State, app string) int {
	me := st.devID()
	for _, r := range cfg.Rules {
		if r.On && r.Kind == "session" && r.forDevice(me) && matchApp(cfg, st, r.App, app) && r.Minutes > 0 {
			return r.Minutes
		}
	}
	return 0
}

// Warn — ogohlantirish: Pct = 0 — "5 daqiqa qoldi", aks holda limitning Pct foizi ishlatildi.
type Warn struct {
	Rule Rule
	Pct  int
	Left int // soniya
}

// WarnDue — kunlik limit tugashiga ≤5 daqiqa qolganda va cfg.WarnAt foizlarida (har biri kuniga bir marta).
func WarnDue(cfg *Config, st *State, t time.Time) []Warn {
	var out []Warn
	me := st.devID()
	for _, r := range cfg.Rules {
		mins := RuleMinutes(&r, t)
		if !r.On || r.Kind != "daily" || mins <= 0 || !r.forDevice(me) || r.Skip == DayKey(t) {
			continue
		}
		used := usedFor(cfg, st, r.App, t) + r.Away.at(t)
		left := mins*60 - used
		if left <= 0 {
			continue
		}
		st.mu.Lock()
		// Eng katta yetilgan foiz bitta xabar bo'ladi (50% va 80% bir vaqtda yetilsa — faqat 80%)
		best := -1
		wa := cfg.WarnAt
		if len(r.WarnAt) > 0 {
			wa = r.WarnAt
		}
		for _, p := range wa {
			if p <= 0 || p >= 100 || used*100 < mins*60*p {
				continue
			}
			key := DayKey(t) + "|" + r.App + "|p" + itoa(p)
			if !st.Warned[key] {
				st.Warned[key] = true
				if p > best {
					best = p
				}
			}
		}
		key := DayKey(t) + "|" + r.App
		if mins > 5 && left <= 300 && !st.Warned[key] {
			st.Warned[key] = true
			best = 0
		}
		st.mu.Unlock()
		if best >= 0 {
			out = append(out, Warn{r, best, left})
		}
	}
	return out
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	neg := n < 0
	if neg {
		n = -n
	}
	var b [20]byte
	i := len(b)
	for n > 0 {
		i--
		b[i] = byte('0' + n%10)
		n /= 10
	}
	if neg {
		i--
		b[i] = '-'
	}
	return string(b[i:])
}

// ---------- Hodisalar (bloklash/ogohlantirish) → server → Telegram ----------
type Event struct {
	Kind   string `json:"kind"` // block | site_block | warn
	App    string `json:"app"`
	Label  string `json:"label"`
	Reason string `json:"reason"`
	At     int64  `json:"at"` // ms
}

// AddEvent — hodisani navbatga qo'shadi (bir xil hodisa 60 soniyada bir marta; navbat 200 tadan oshmaydi).
func (s *State) AddEvent(t time.Time, kind, app, label, reason string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.lastEvent == nil {
		s.lastEvent = map[string]time.Time{}
	}
	key := kind + "|" + app
	if last, ok := s.lastEvent[key]; ok && t.Sub(last) < 60*time.Second {
		return false
	}
	s.lastEvent[key] = t
	s.Events = append(s.Events, Event{kind, app, label, reason, t.UnixMilli()})
	if len(s.Events) > 200 {
		s.Events = s.Events[len(s.Events)-200:]
	}
	return true
}

// TakeEvents — yuborish uchun navbatdagi hodisalar (muvaffaqiyatsiz bo'lsa ReturnEvents bilan qaytariladi).
func (s *State) TakeEvents() []Event {
	s.mu.Lock()
	defer s.mu.Unlock()
	ev := s.Events
	s.Events = nil
	return ev
}

func (s *State) ReturnEvents(ev []Event) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.Events = append(ev, s.Events...)
}

// ---------- Faol foydalanish: video/o'yinda klaviaturaga tegilmasa ham vaqt hisoblanadi ----------
// mediaApps — video pleyerlar: film ko'rilayotganda sichqoncha ishlatilmaydi, lekin vaqt o'tyapti
var mediaApps = map[string]bool{
	"vlc.exe": true, "mpv.exe": true, "potplayermini64.exe": true, "potplayermini.exe": true, "mpc-hc64.exe": true, "mpc-hc.exe": true,
	"mpc-be64.exe": true, "kmplayer.exe": true, "wmplayer.exe": true, "video.ui.exe": true, "netflix.exe": true, "stremio.exe": true,
	"kodi.exe": true, "plex.exe": true, "smplayer.exe": true, "celluloid.exe": true, "totem.exe": true, "haruna.exe": true, "mplayer.exe": true,
}

// videoSites — brauzerda ochiq bo'lsa, harakatsizlikda ham hisoblanadigan saytlar (sarlavhadan)
var videoSites = map[string]bool{
	"site:youtube": true, "site:netflix": true, "site:twitch": true, "site:kinopoisk": true, "site:primevideo.com": true,
	"site:disneyplus.com": true, "site:rutube.ru": true, "site:ivi.ru": true, "site:mover.uz": true, "site:kick.com": true, "site:tiktok": true,
}

// ActiveUse — shu soniya hisoblanadimi: odatda 2 daqiqa harakatsizlikdan keyin to'xtaydi; video pleyer va video saytda — 3 soatgacha,
// o'yinlarda (geympad bilan o'ynalganda klaviatura ishlamaydi) — 30 daqiqagacha.
func ActiveUse(idle uint32, exe, title string, rules []Rule, cats map[string]string) bool {
	s, _ := SiteOf(title, rules)
	return activeUse(idle, exe, s.Key, cats)
}

func activeUse(idle uint32, exe, site string, cats map[string]string) bool {
	if idle < 120 {
		return true
	}
	if mediaApps[exe] {
		return idle < 3*3600
	}
	if Browsers[exe] {
		if videoSites[site] {
			return idle < 3*3600
		}
		return false
	}
	if cats[exe] == "games" || AutoCat(exe, "") == "games" {
		return idle < 30*60
	}
	return false
}

// ---------- ☕ Majburiy tanaffus (kind=break) ----------
type brk struct{ start, last, until time.Time }

var (
	brkMu sync.Mutex
	brks  = map[string]*brk{}
)

func (s *State) breakUntil(id string) time.Time {
	brkMu.Lock()
	defer brkMu.Unlock()
	if b := brks[id]; b != nil {
		return b.until
	}
	return time.Time{}
}

// BreakTick — har soniyada faol ilova uchun: uzluksiz ishlatish Minutes ga yetsa — Break daqiqa bloklanadi.
// 2 daqiqadan ko'p uzilish bo'lsa — hisob boshidan.
func BreakTick(cfg *Config, st *State, app string, t time.Time) (started *Rule) {
	brkMu.Lock()
	defer brkMu.Unlock()
	for i := range cfg.Rules {
		r := &cfg.Rules[i]
		if r.Kind != "break" || !r.On || r.Minutes <= 0 || r.Break <= 0 || r.Skip == DayKey(t) || !matchApp(cfg, st, r.App, app) {
			continue
		}
		b := brks[r.ID]
		if b == nil {
			b = &brk{}
			brks[r.ID] = b
		}
		if b.until.After(t) {
			continue
		}
		if t.Sub(b.last) > 2*time.Minute {
			b.start = t
		}
		b.last = t
		if t.Sub(b.start) >= time.Duration(r.Minutes)*time.Minute {
			b.until = t.Add(time.Duration(r.Break) * time.Minute)
			b.start = b.until
			started = r
		}
	}
	return started
}
