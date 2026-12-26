# CI: Firefox yig'masi — filtr yoqilganmi, reklama so'rovi to'siladimi, sahifa skripti ishlaydimi
import http.server, os, sys, threading, time
from selenium import webdriver
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        self.send_response(200); self.send_header('Content-Type', 'text/html; charset=utf-8'); self.end_headers()
        self.wfile.write(b'<!doctype html><title>t</title><h1>Yangilik</h1><div class="ad-slot" style="height:90px">AD</div>')
s = http.server.ThreadingHTTPServer(('127.0.0.1', 8130), H); threading.Thread(target=s.serve_forever, daemon=True).start()
o = webdriver.FirefoxOptions(); o.add_argument('-headless'); d = webdriver.Firefox(options=o)
d.set_script_timeout(20)
JS = '''const cb=arguments[1];fetch(arguments[0],{mode:'no-cors',cache:'no-store'}).then(()=>cb('ochiq'),e=>cb('yopiq'))'''
def look():
    d.get('http://127.0.0.1:8130/'); time.sleep(2)
    return [d.execute_async_script(JS, u) for u in ('https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js', 'https://example.com/')], d.execute_script("return getComputedStyle(document.querySelector('.ad-slot')).display")
a = look(); print('oldin', a); print('versiya', d.capabilities['browserVersion'])
d.install_addon(os.path.abspath('downloads/focusgate-firefox.zip'), temporary=True)
for i in range(12):
    time.sleep(2); b = look()
    if b[0][0] == 'yopiq' and b[1] == 'none': break
print('keyin', b); d.quit()
sys.exit(0 if b == (['yopiq', 'ochiq'], 'none') else 1)
