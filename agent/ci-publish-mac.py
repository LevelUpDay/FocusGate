# CI: sinovdan o'tgan FocusGate-mac.zip yangi versiya bo'lsa — version.json ga yozadi (keyingi qadam commit qiladi).
import hashlib
import json
import re
import sys

v = re.search(r'const Version = "([\d.]+)"', open('agent/api.go', encoding='utf-8').read()).group(1)
j = json.load(open('downloads/version.json', encoding='utf-8'))
if j.get('mac', {}).get('version') == v:
    print('v' + v + ' allaqachon chiqarilgan')
    sys.exit()
if j['version'] != v:  # Windows/Linux hali chiqarilmagan — sayt bilan birga chiqadi
    print('v' + v + ' hali chiqarilmagan')
    sys.exit()
j['mac'] = {'version': v, 'sha256': hashlib.sha256(open('downloads/FocusGate-mac.zip', 'rb').read()).hexdigest(),
            'url': 'https://levelupday.github.io/FocusGate/downloads/FocusGate-mac.zip'}
json.dump(j, open('downloads/version.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
open('publish', 'w').write(v)
