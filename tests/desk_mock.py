# Sinov uchun soxta server: sayt + Supabase (kirish, ulash, sinxron). python tests/desk_mock.py <papka> <port>
import http.server, json, os, sys, time, base64, secrets, threading
root=sys.argv[1]; port=int(sys.argv[2]); os.chdir(root)
DB={'cfg':{}, 'pair':{}, 'dev':[], 'log':[]}
UID='11111111-1111-4111-8111-111111111111'
def jwt():
    b=lambda o: base64.urlsafe_b64encode(json.dumps(o).encode()).rstrip(b'=').decode()
    return b({'alg':'HS256','typ':'JWT'})+'.'+b({'sub':UID,'exp':int(time.time())+9999,'role':'authenticated'})+'.'+secrets.token_urlsafe(20)
USER={'id':UID,'aud':'authenticated','role':'authenticated','email':'a@b.uz','user_metadata':{'name':'Sinov'},'app_metadata':{},'identities':[],'created_at':'2026-01-01T00:00:00Z'}
SES=lambda:{'access_token':jwt(),'token_type':'bearer','expires_in':9999,'expires_at':int(time.time())+9999,'refresh_token':'r1','user':USER}
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
    def j(self,o,c=200):
        b=json.dumps(o).encode(); self.send_response(c)
        for k,v in {'Content-Type':'application/json','Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*','Content-Length':str(len(b))}.items(): self.send_header(k,v)
        self.end_headers(); self.wfile.write(b)
    def do_OPTIONS(self):
        self.send_response(204)
        for k in ('Origin','Methods'): self.send_header('Access-Control-Allow-'+k,'*')
        self.send_header('Access-Control-Allow-Headers', self.headers.get('Access-Control-Request-Headers','*')); self.end_headers()
    def api(self,body):
        p=self.path.split('?')[0]; DB['log'].append([self.command,self.path,body])
        if p=='/_cfg': DB['cfg']=body; return self.j({}) # sinov: qurilmaga boradigan sozlama
        if p=='/_log': return self.j(DB)
        if p.endswith('/settings'): return self.j({'external':{'google':True}})
        if '/auth/v1/token' in p: return self.j(SES())
        if p.endswith('/auth/v1/user'): return self.j(USER)
        if '/rest/v1/' in p:
            t=p.split('/rest/v1/')[1]
            if t=='fg_devices': return self.j(DB['dev'])
            if t.startswith('rpc/'): return self.j(None)
            if 'object+json' in self.headers.get('Accept',''): return self.j({'code':'PGRST116','message':'0 rows','details':'0 rows'},406)
            return self.j([])
        if p.endswith('/functions/v1/focusgate'):
            a=body.get('action')
            if a=='pair_start':
                c='ABCD-EF2'+str(3+len(DB['pair'])%6); DB['pair'][c]={'name':body['name']}; return self.j({'code':c})
            if a=='pair_approve':
                x=DB['pair'][body['code']]; x['token']='a'*64
                DB['dev']=[{'id':'22222222-2222-4222-8222-222222222222','name':x['name'],'kind':'phone' if 'Android' in x['name'] else 'pc','label':None,'parent_id':None,'last_seen':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()),'agent_version':'0.11.0','created_at':'2026-01-01T00:00:00Z','apps':[]}]
                return self.j({'ok':True,'device':{'kind':'pc'}})
            if a=='pair_poll':
                x=DB['pair'].get(body['code'],{}); return self.j({'token':x['token']} if x.get('token') else {'pending':True})
            if a=='sync': return self.j({'config':DB['cfg'],'device':{'id':DB['dev'][0]['id'],'name':DB['dev'][0]['name']},'now':int(time.time()*1000),'friend_reqs':[]}) if DB['dev'] else self.j({'error':'x'},401)
            return self.j({'ok':True})
        return self.j({'error':'x'},404)
    def do_POST(self):
        n=int(self.headers.get('Content-Length') or 0); b=self.rfile.read(n)
        try: b=json.loads(b)
        except Exception: b={}
        self.api(b)
    def do_GET(self):
        if self.path.startswith(('/auth/','/rest/','/functions/','/_log')): return self.api({})
        super().do_GET()
http.server.ThreadingHTTPServer(('127.0.0.1',port),H).serve_forever()
