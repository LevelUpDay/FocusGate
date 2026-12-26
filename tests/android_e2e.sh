#!/bin/bash
# Emulyator ichida ishga tushadi (.github/workflows/android.yml)
mkdir -p site && cp -r *.html *.js *.css manifest.json icons fonts vendor site/ && rm -f site/sw.js && mkdir -p site/downloads && cp downloads/ads.txt site/downloads/
sed -i "s#https://fhfffabubxoqfwerawom.supabase.co#http://10.0.2.2:8123#g" site/app.js
python3 tests/desk_mock.py site 8123 & M=$!
timeout 540 node tests/android_e2e.mjs; R=$?
kill $M
python3 - <<'P'
import glob,io,base64
from PIL import Image
for f in sorted(glob.glob('and_*.png')):
    try: i=Image.open(f).convert('RGB'); i.thumbnail((420,900)); b=io.BytesIO(); i.save(b,'JPEG',quality=70); print('SHOT',f[4:-4],base64.b64encode(b.getvalue()).decode())
    except Exception as e: print('rasm yoq',f,e)
P
exit $R
