"""Private, loopback-only synthetic integration harness. No real auth, CV or payment data.
Run with required dependencies installed into a separate virtual environment/target.
"""
import argparse, copy, importlib.util, json, mimetypes, os, pathlib, re, secrets, subprocess, sys, threading, urllib.request
from http.server import ThreadingHTTPServer
from urllib.parse import urlparse
ROOT=pathlib.Path(__file__).resolve().parents[3]
def module(name,file):
 spec=importlib.util.spec_from_file_location(name,file);m=importlib.util.module_from_spec(spec);sys.modules[name]=m;spec.loader.exec_module(m);return m
def call(base,path,body=None,token=None):
 h={'Content-Type':'application/json'} if body is not None else {}
 if token:h['Authorization']='Bearer '+token
 with urllib.request.urlopen(urllib.request.Request(base+path,data=json.dumps(body).encode() if body is not None else None,headers=h),timeout=10) as f:return json.load(f)
def main():
 args=argparse.ArgumentParser();args.add_argument('--chrome',required=True);args.add_argument('--out',required=True);args.add_argument('--android-watch',action='store_true');a=args.parse_args()
 out=pathlib.Path(a.out).resolve();out.mkdir(parents=True,exist_ok=False)
 sync=module('sync_server',ROOT/'services/cv-sync-lab/server.py')
 oidc=sync.MockOIDC(secrets.token_bytes(32));store=sync.Store(str(out/'synthetic-sync.sqlite'),secrets.token_bytes(32),oidc)
 ss=sync.serve(store,0);threading.Thread(target=ss.serve_forever,daemon=True).start()
 su=f'http://127.0.0.1:{ss.server_address[1]}'
 pol_dir=ROOT/'services/ai-policy-lab';sys.path.insert(0,str(pol_dir))
 policy=module('policy',pol_dir/'policy.py');pol=module('policy_server',pol_dir/'server.py')
 admin=secrets.token_urlsafe(32);ledger=policy.Ledger(out/'synthetic-policy.sqlite')
 ps=None
 try:
  # Two independent verified mock-provider proofs yield a single canonical UUID.
  one=call(su,'/lab/v2/session',{'mockProof':oidc.issue('https://mock-google.invalid','synthetic-ui-account')})
  two=call(su,'/lab/v2/session',{'mockProof':oidc.issue('https://mock-google.invalid','synthetic-ui-account')})
  assert one['uid']==two['uid'] and one['sessionToken']!=two['sessionToken']
  assert store.uid(one['sessionToken'])==store.uid(two['sessionToken'])==one['uid']
  uid=one['uid'];token=ledger.add_user(uid)
  p=copy.deepcopy(policy.DEFAULT);p.update(provider_enabled=True,rewards_enabled=False,sales_enabled=True)
  ledger.set_config(p,ledger.config()['version'],'Synthetic UI integration fixture')
  base=pol.make_handler(ledger,admin)
  allowed={}
  for f in ('index.html','app.mjs','policy.mjs','preview.css','status.json','strings.json'):
   allowed['/web/labs/ai-policy/'+f]=ROOT/'web/labs/ai-policy'/f
  for f in ('ibm_plex_sans_arabic_regular.ttf','ibm_plex_sans_arabic_bold.ttf'):
   allowed['/android/app/src/main/res/font/'+f]=ROOT/'android/app/src/main/res/font'/f
  allowed['/web/public/brand/mark-forest.svg']=ROOT/'web/public/brand/mark-forest.svg'
  allowed['/branding/assets/mark-reverse.svg']=ROOT/'branding/assets/mark-reverse.svg'
  class Handler(base):
   def route(self):
    path=urlparse(self.path).path
    # Follow the policy lab host/origin restrictions; no generic static file handler or CORS.
    host=self.headers.get('Host','')
    # Only the emulator-host loopback bridge on this precise ephemeral port; no admin routes from this host,
    # no external listener, and no real identity. The user cannot supply an account ID.
    if a.android_watch and host=='10.0.2.2:'+str(self.server.server_address[1]):
     if self.client_address[0]!='127.0.0.1' or self.headers.get('Origin') is not None or path not in ('/lab/client-session','/v2/ai/status','/v2/ai/run'):
      raise policy.Error('Emulator mock endpoint denied',403)
     self.headers.replace_header('Host','127.0.0.1:'+str(self.server.server_address[1]))
     host=self.headers.get('Host','')
    if not re.fullmatch(r'(127\.0\.0\.1|localhost):[0-9]{1,5}',host):raise policy.Error('Loopback host required',403)
    if self.headers.get('Origin') not in (None,'http://'+host):raise policy.Error('Origin denied',403)
    if self.command=='GET' and path=='/lab/client-session':
     # This testing-only route returns one deliberately synthetic policy bearer from the verified mock account.
     # Production must validate/rotate/revoke canonical auth sessions, never use a fixture route.
     return self.reply(200,{'token':token,'lab':True})
    if self.command=='GET' and path in allowed:
     f=allowed[path];raw=f.read_bytes();mime={'.mjs':'application/javascript','.json':'application/json','.ttf':'font/ttf','.svg':'image/svg+xml'}.get(f.suffix,mimetypes.guess_type(str(f))[0] or 'text/plain')
     self.send_response(200);self.headers_common(mime);self.send_header('Content-Length',str(len(raw)));self.end_headers();self.wfile.write(raw);return
    return super().route()
  ps=ThreadingHTTPServer(('127.0.0.1',0),Handler);threading.Thread(target=ps.serve_forever,daemon=True).start()
  pu=f'http://127.0.0.1:{ps.server_address[1]}'
  # Grants are synthetic service-side, never charged or unlocked by client flags.
  trial=call(pu,'/v2/ai/trial',{},token);assert trial=={'granted':True,'balance':1}
  again=call(pu,'/v2/ai/trial',{},token);assert again=={'granted':False,'balance':1}
  buy=call(pu,'/lab/admin/mock-purchase',{'tx':'synthetic-ui-pack-A','user':uid,'sku':'lab_credit10','state':'PURCHASED'},admin)
  before=call(pu,'/v2/ai/status',token=token);assert before['balance']==11 and before['lab'] and before['reward']['web_available'] is False
  print('PASS synthetic sync two session proofs share canonical ID; policy seed bound to that ID; trial once and mock pack, server balance 11',flush=True)
  env={**os.environ,'CV_TEST_ADMIN':admin}
  if a.android_watch:
   (out/'port.txt').write_text(str(ps.server_address[1]),encoding='ascii')
   print('ANDROID_PORT='+str(ps.server_address[1]),flush=True)
  runner='android-watch.mjs' if a.android_watch else 'browser-smoke.mjs'
  res=subprocess.run(['node',str(ROOT/'web/labs/ai-policy'/runner),pu,str(pathlib.Path(a.chrome)),str(out)],env=env,check=False,timeout=720 if a.android_watch else 180)
  assert res.returncode==0,('browser QA failed',res.returncode)
  after=call(pu,'/v2/ai/status',token=token);assert after['balance']==10,after['balance']
  print('PASS actual server ledger after browser mock spend 10, no local debit, same canonical account',flush=True)
 finally:
  if ps:ps.shutdown();ps.server_close()
  ss.shutdown();ss.server_close();store.db.close()
if __name__=='__main__':main()
