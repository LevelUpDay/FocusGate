#!/usr/bin/env python3
"""Reklama filtrlarini yig'adi: AdGuard filtrlari → extension/ads/ va downloads/ads.txt.

    python3 extension/build-ads.py        # npm'dan oxirgi filtrlarni oladi
    ADS_SRC=/papka python3 ...            # tayyor papka: dnr/, scriptlets/, extended-css/ (har birida package/)

Natija:
  ads/net.json, track.json, annoy.json — tarmoq qoidalari (declarativeNetRequest). Oddiy domen qoidalari bittaga birlashtirilgan
  ads/css.json     — yashirish qoidalari: umumiy (class/id bo'yicha) va saytga xos
  ads/scriptlets.js, ads/js.json — sahifa ichidagi tayyor kichik skriptlar va qaysi saytga qaysi biri
  ads/yt.js        — YouTube: sahifa kodidan oldin ishga tushadi
  ads/extcss.js, ads/res/ — murakkab tanlagichlar kutubxonasi, zararsiz o'rinbosar fayllar
  downloads/ads.txt — reklama domenlari (kompyuter dasturi va Android)
"""
import collections, json, os, re, shutil, subprocess, sys, tempfile, time

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'ads')
LIST = os.path.join(HERE, '..', 'downloads', 'ads.txt')
ADS, TRACK, ANNOY = (2, 1, 11), (3,), (18, 19)  # asosiy, rus, mobil | kuzatuvchilar | cookie va qalqib chiquvchi oynalar
OWN = ('levelupday.github.io', 'supabase.co', 'timelatch.app')


def fetch():
    d = os.environ.get('ADS_SRC')
    if d:
        return d
    d = tempfile.mkdtemp()
    for name, pkg in (('dnr', '@adguard/dnr-rulesets'), ('scriptlets', '@adguard/scriptlets'), ('extended-css', '@adguard/extended-css')):
        t = subprocess.run(['npm', 'pack', '--silent', pkg], cwd=d, check=True, capture_output=True, text=True).stdout.split()[-1]
        os.mkdir(os.path.join(d, name))
        subprocess.run(['tar', 'xzf', t, '-C', name], cwd=d, check=True)
    return d


SRC = fetch()
P = lambda *a: os.path.join(SRC, *a)
dump = lambda o: json.dumps(o, ensure_ascii=False, separators=(',', ':'))


def write(name, text):
    with open(os.path.join(OUT, name), 'w', encoding='utf-8', newline='\n') as f:
        f.write(text)


def load(n):
    r = json.load(open(P('dnr/package/dist/filters/chromium-mv3/declarative/ruleset_%d/ruleset_%d.json' % (n, n)), encoding='utf-8'))
    meta = json.loads(''.join(x['metadata']['chunk'] for x in r if x.get('metadata', {}).get('chunk')))
    return [x for x in r if x['condition'].get('urlFilter') != 'dummy.rule.adguard.com'], meta['filterContent'].splitlines()


RULES, TEXT = {}, {}
for n in ADS + TRACK + ANNOY:
    RULES[n], TEXT[n] = load(n)

shutil.rmtree(OUT, ignore_errors=True)
os.makedirs(os.path.join(OUT, 'res'))

# ---------- Tarmoq ----------
DOM = re.compile(r'\|\|([a-z0-9.-]+\.[a-z0-9-]+)\^')
used_res, free = set(), {}


def net(ids, name):
    group, rest = collections.OrderedDict(), []
    for n in ids:
        for x in RULES[n]:
            a, c = dict(x['action']), dict(x['condition'])
            ep = a.get('redirect', {}).get('extensionPath')
            if ep:
                f = ep.rsplit('/', 1)[1]
                if not os.path.exists(P('scriptlets/package/dist/redirect-files', f)):
                    a = {'type': 'block'}
                else:
                    used_res.add(f)
                    a = {'type': 'redirect', 'redirect': {'extensionPath': '/ads/res/' + f}}
            r = {'priority': x.get('priority', 1), 'action': a}
            m = DOM.fullmatch(c.get('urlFilter', ''))
            if m and 'requestDomains' not in c:
                del c['urlFilter']
                group.setdefault(json.dumps([r, c], sort_keys=True), set()).add(m[1])
            else:
                rest.append(dict(r, condition=c))
    out = []
    for k, d in group.items():
        r, c = json.loads(k)
        out.append(dict(r, condition=dict(c, requestDomains=sorted(d))))
    out += rest
    out.sort(key=lambda r: r['action']['type'] in ('block', 'redirect'))  # avval ruxsatlar: hisobda ular "to'sildi" emas
    free[name] = sum(r['action']['type'] not in ('block', 'redirect') for r in out)
    for i, r in enumerate(out, 1):
        r['id'] = i
    write(name + '.json', '[' + ',\n'.join(map(dump, out)) + ']')
    return len(out)


# O'zbek saytlari: o'zimizning filtr (ads-uz.txt)
UZ = open(os.path.join(HERE, 'ads-uz.txt'), encoding='utf-8').read().split('\n')
TEXT['uz'], RULES['uz'] = UZ, [{'priority': 1, 'action': {'type': 'block'}, 'condition': {'urlFilter': l}} for l in UZ if l.startswith('||')]
counts = {k: net(v, k) for k, v in (('net', ADS + ('uz',)), ('track', TRACK), ('annoy', ANNOY))}
for f in used_res:
    shutil.copy(P('scriptlets/package/dist/redirect-files', f), os.path.join(OUT, 'res', f))

# ---------- Domenlar ro'yxati (DNS va PAC): faqat shartsiz bloklanadiganlar ----------
block, allow = set(), set()
for n in ADS:
    for l in TEXT[n]:
        m = re.fullmatch(r'(@@)?\|\|([a-z0-9.-]+\.[a-z0-9-]+)\^(?:\$(.*))?', l)
        if not m:
            continue
        opt = [o for o in (m[3] or '').split(',') if o not in ('', 'important', 'all')]
        if m[1]:
            # Butun domenga ruxsat (faqat ayrim saytlarda emas) — umumiy ro'yxatga kirmaydi
            if not any(o.startswith('domain=') or o in ('popup', 'generichide', 'genericblock', 'elemhide', 'jsinject', 'specifichide', 'content', 'extension', 'urlblock') for o in opt):
                allow.add(m[2])
        elif not opt:
            block.add(m[2])
# Ro'yxatda faqat qism yo'l bilan yozilgan, lekin butunlay reklama uchun ishlaydigan katta tarmoqlar
block |= {'an.yandex.ru', 'pagead2.googlesyndication.com', 'tpc.googlesyndication.com', 'googleads.g.doubleclick.net', 'securepubads.g.doubleclick.net',
          'ad.doubleclick.net', 'adservice.google.com', 'yandexadexchange.net', 'admob.com', 'ads.youtube.com',
          'cdn.taboola.com', 'trc.taboola.com', 'widgets.outbrain.com'}
allow -= {'ads.youtube.com'}
block = {d for d in block if not d.rsplit('.', 1)[1].isdigit() and d not in allow and not any(d == o or d.endswith('.' + o) for o in OWN)}


def parents(d):
    p = d.split('.')
    return ('.'.join(p[i:]) for i in range(1, len(p) - 1))


block = {d for d in block if not any(p in block for p in parents(d))}
stamp = next((l.split(':', 1)[1].strip() for l in TEXT[2] if l.startswith('! TimeUpdated')), time.strftime('%F'))
with open(LIST, 'w', encoding='ascii', newline='\n') as f:
    f.write('# Timelatch reklama domenlari. Manba: AdGuard Base, Russian, Mobile Ads (GPL-3.0). %s\n' % stamp)
    f.write('\n'.join(sorted(block)) + '\n')

# ---------- Yashirish va sahifa skriptlari ----------
LINE = re.compile(r'^(.*?)(#@?%#|#@?\$\??#|#@?\??#)(.+)$')
HOST = re.compile(r'~?[a-z0-9\u0080-\uffff.*-]+$', re.I)


def host_ok(h):
    return bool(HOST.fullmatch(h)) and (h.count('*') == 0 or (h.endswith('.*') and h.count('*') == 1))


gen, wide = collections.defaultdict(list), []
sels, sel_i = [], {}
site = collections.defaultdict(lambda: collections.defaultdict(list))
exc = collections.defaultdict(set)
js, jex = collections.defaultdict(list), collections.defaultdict(set)
calls, call_i = [], {}
yt_raw = []
no_gen, no_hide = set(), set()
core = json.load(open(P('scriptlets/package/dist/scriptlets.corelibs.json'), encoding='utf-8'))
FN = {n: s['names'][0] for s in core['scriptlets'] for n in s['names']}


def idx(s, arr, m):
    if s not in m:
        m[s] = len(arr)
        arr.append(s)
    return m[s]


def args_of(s):
    """//scriptlet('nom', "a", 'b') → ro'yxat"""
    out, i = [], 0
    while i < len(s):
        q = s[i]
        if q in '\'"':
            j, b = i + 1, ''
            while j < len(s) and s[j] != q:
                if s[j] == '\\' and j + 1 < len(s) and s[j + 1] == q:
                    j += 1
                b += s[j]
                j += 1
            out.append(b)
            i = j
        i += 1
    return out


for grp, ids in (('a', ADS + ('uz',)), ('t', TRACK), ('n', ANNOY)):
    for n in ids:
        for l in TEXT[n]:
            if not l or l[0] in '![':
                continue
            if l.startswith('@@'):
                m = re.fullmatch(r'@@\|\|([a-z0-9.-]+)\^?\$(.*)', l)
                if m:
                    o = m[2].split(',')
                    if 'generichide' in o:
                        no_gen.add(m[1])
                    if 'elemhide' in o or 'document' in o:
                        no_hide.add(m[1])
                continue
            m = LINE.match(l)
            if not m or '##^' in l:
                continue
            hosts, op, body = [h for h in m[1].split(',') if h], m[2], m[3].strip()
            hosts = [h.lower() for h in hosts if host_ok(h)]
            if m[1] and not hosts:
                continue
            neg, pos = [h[1:] for h in hosts if h[0] == '~'], [h for h in hosts if h[0] != '~']
            if op in ('#%#', '#@%#'):
                if not body.startswith('//scriptlet('):
                    if op == '#%#' and any(h.endswith('youtube.com') for h in pos):
                        yt_raw.append((pos, body))
                    continue
                a = args_of(body[12:])
                if not a or a[0] not in FN:
                    continue
                k = idx(dump([FN[a[0]]] + a[1:]), calls, call_i)
                for h in pos:
                    (jex[h].add if op == '#@%#' else js[h].append)(k if op == '#@%#' else [grp, k])
                continue
            bad = '@' in op
            kind = 'x' if '?' in op or re.search(r':(contains|has-text|upward|matches-css|matches-attr|matches-property|xpath|nth-ancestor|remove|-abp-)', body) else 'c' if '$' in op else 's'
            if bad:
                for h in pos or ['']:
                    exc[h].add(body)
                continue
            if not pos:
                if neg or kind != 's' or grp == 't':
                    continue
                t = re.match(r'([.#][A-Za-z0-9_-]+)', body)
                if t and ',' not in body:
                    gen[t[1]].append((grp, body))
                else:
                    wide.append((grp, body))
                continue
            k = idx(body, sels, sel_i)
            for h in pos:
                site[h][grp + kind].append(k)
            for h in neg:
                exc[h].add(body)

g_exc = exc.pop('', set())
gen = {t: [[g, s] for g, s in dict.fromkeys(v) if s not in g_exc] for t, v in gen.items()}
simple = {g: [t for t, v in gen.items() if v == [[g, t]]] for g in 'an'}  # tanlagich tokenning o'zi
cx = {t: v for t, v in gen.items() if v and v != [['a', t]] and v != [['n', t]]}
write('css.json', dump({
    'v': stamp, 'gen': {'a': ' '.join(simple['a']), 'n': ' '.join(simple['n'])}, 'gx': cx,
    'wide': {g: [s for k, s in wide if k == g and s not in g_exc] for g in 'an'},
    's': sels, 'site': site, 'exc': {h: sorted(v) for h, v in exc.items() if h}, 'nogen': sorted(no_gen), 'nohide': sorted(no_hide)}))

write('meta.js', '// Yig\'ilgan fayl: build-ads.py\nexport const DATE = %s;\nexport const FREE = %s; // shu raqamgacha — ruxsat qoidalari\n' % (json.dumps(stamp), dump(free)))
need = {json.loads(c)[0] for c in calls}
src = {s['names'][0]: s['scriptlet'] for s in core['scriptlets']}
HEAD = '// AdGuard Scriptlets %s, GPL-3.0 (https://github.com/AdguardTeam/Scriptlets). Yig\'ilgan fayl: build-ads.py\n' % core['version']
write('scriptlets.js', HEAD + 'export const FN = {\n' + ',\n'.join('%s: %s' % (json.dumps(n), src[n]) for n in sorted(need)) + '\n};\n')

# ---------- YouTube ----------
yt, fns = [], set()
seen = set()
for h, rows in js.items():
    if h not in ('youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'tv.youtube.com'):
        continue
    for g, k in rows:
        if g == 'a' and (h, k) not in seen:
            seen.add((h, k))
            c = json.loads(calls[k])
            fns.add(c[0])
            yt.append((h, c))
body = [HEAD + '(function () {\n  const on = (h) => location.hostname === h || location.hostname.endsWith(\'.\' + h);\n  const F = {\n' +
        ',\n'.join('%s: %s' % (json.dumps(n), src[n]) for n in sorted(fns)) + '\n  };',
        '  const run = (h, a, i) => { if (on(h)) try { F[a[0]]({ name: a[0], args: a.slice(1), engine: \'extension\', version: \'1\', verbose: false, uniqueId: \'tl\' + i }, a.slice(1)); } catch (e) {} };']
for i, (h, c) in enumerate(yt):
    body.append('  run(%s, %s, %d);' % (json.dumps(h), dump(c), i))
for h, code in yt_raw:
    h = [x for x in h if x.endswith('youtube.com')]
    body.append('  if (%s.some(on)) try { %s } catch (e) {}' % (json.dumps(h), code))
write('yt.js', '\n'.join(body) + '\n})();\n')
for h in ('youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'tv.youtube.com'):
    js.pop(h, None)
write('js.json', dump({'calls': [json.loads(c) for c in calls], 'site': js, 'exc': {h: sorted(v) for h, v in jex.items()}}))

shutil.copy(P('extended-css/package/dist/extended-css.min.js'), os.path.join(OUT, 'extcss.js'))
shutil.copy(P('dnr/package/LICENSE'), os.path.join(OUT, 'LICENSE'))
write('README.md', """# Reklama filtrlari

Bu papka `python3 extension/build-ads.py` bilan yig'iladi, qo'lda o'zgartirilmaydi.

Manba: AdGuard Base (EasyList bilan), Russian (RU AdList bilan), Mobile Ads, Tracking Protection, Cookie Notices, Popups filtrlari,
[Scriptlets](https://github.com/AdguardTeam/Scriptlets) va [ExtendedCss](https://github.com/AdguardTeam/ExtendedCss).
Hammasi GPL-3.0 (`LICENSE`), shu papkadagi fayllarga ham shu litsenziya tegishli.

Filtrlar sanasi: %s
""" % stamp)
print('qoidalar', counts, '| domenlar', len(block), '| saytlar', len(site), '| skript saytlari', len(js), '| YouTube', len(yt), '+', len(yt_raw), '|', stamp)
for f in sorted(os.listdir(OUT)):
    if os.path.isfile(os.path.join(OUT, f)):
        print('  %-14s %6d KB' % (f, os.path.getsize(os.path.join(OUT, f)) // 1024))
if counts['net'] > 28000 or counts['net'] < 5000 or len(block) < 20000:
    sys.exit('kutilmagan son: filtrlar formati o\'zgargan bo\'lishi mumkin')
