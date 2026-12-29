"""Offline-only credit economics prototype. No integration with actual payment, advertising or AI."""
import copy, json, sqlite3, time, secrets, hmac, hashlib, re
from contextlib import contextmanager
from datetime import datetime
from zoneinfo import ZoneInfo
DAY=86400
DEFAULT={"schema":2,"provider_enabled":False,"rewards_enabled":False,"sales_enabled":False,
 "trial_credits":1,"reward_credits":1,"ads_per_day":3,"cooldown_seconds":300,
 "action_costs":{"paragraph":1,"bullets":1,"draft":3,"tailor":3,"cover_letter":1,"interview":1},
 "feature_enabled":{"paragraph":True,"bullets":True,"draft":True,"tailor":True,"cover_letter":True,"interview":True},
 "placements":{"android":{"enabled":False},"web":{"enabled":False}},
 "pack":{"credits":10,"product_id":"lab_credit10","price_hypothesis_egp":39},
 "pass":{"credits":35,"days":30,"product_id":"lab_pass30","price_hypothesis_egp":49},
 "global_daily_units":100,"global_monthly_units":1000,"user_daily_units":30,
 "model":"lab-fixture-v1","local_core_free":True}
ACTIONS=set(DEFAULT["action_costs"])
class Error(Exception):
 def __init__(self,msg,status=400): self.status=status; super().__init__(msg)
def strict(d,keys):
 if type(d) is not dict or set(d)!=set(keys): raise Error("Unknown or missing fields")
def integer(v,lo,hi):
 if type(v) is not int or not lo<=v<=hi: raise Error(f"Integer must be {lo}–{hi}")
def boolean(v):
 if type(v) is not bool: raise Error("Expected boolean")
def ident(v):
 if type(v) is not str or not re.fullmatch(r"[A-Za-z0-9_-]{1,100}",v): raise Error("Invalid opaque identifier")
 return v
def validate(p):
 strict(p,DEFAULT)
 for k in ["provider_enabled","rewards_enabled","sales_enabled"]: boolean(p[k])
 if type(p["schema"]) is not int or p["schema"]!=2 or p["model"]!="lab-fixture-v1" or p["local_core_free"] is not True: raise Error("Locked safety invariant")
 if type(p["trial_credits"]) is not int or p["trial_credits"]!=1 or type(p["reward_credits"]) is not int or p["reward_credits"]!=1: raise Error("Trial and rewarded grant fixed at one")
 integer(p["ads_per_day"],0,10); integer(p["cooldown_seconds"],0,3600)
 strict(p["action_costs"],ACTIONS); strict(p["feature_enabled"],ACTIONS)
 for k in ACTIONS: integer(p["action_costs"][k],1,10); boolean(p["feature_enabled"][k])
 strict(p["placements"],{"android","web"})
 for v in p["placements"].values(): strict(v,{"enabled"}); boolean(v["enabled"])
 if p["placements"]["web"]["enabled"]: raise Error("Web rewarded inventory not approved")
 strict(p["pack"],DEFAULT["pack"]); strict(p["pass"],DEFAULT["pass"])
 integer(p["pack"]["credits"],1,100); integer(p["pass"]["credits"],1,100)
 if type(p["pass"]["days"]) is not int or p["pass"]["days"]!=30: raise Error("Only 30-day nonrenewing pass")
 for g in ["pack","pass"]:
  if p[g]["product_id"]!=DEFAULT[g]["product_id"]: raise Error("Mock product ID locked")
  integer(p[g]["price_hypothesis_egp"],1,10000)
 integer(p["global_daily_units"],1,2000); integer(p["global_monthly_units"],1,20000); integer(p["user_daily_units"],1,100)
 if p["user_daily_units"]>p["global_daily_units"] or p["global_daily_units"]>p["global_monthly_units"]: raise Error("Inconsistent capacity")
 return copy.deepcopy(p)
def canon(x): return json.dumps(x,sort_keys=True,separators=(",",":"))
def period(ts): return datetime.fromtimestamp(ts,ZoneInfo("Africa/Cairo")).strftime("%Y-%m-%d")
def tokenhash(x): return hashlib.sha256(x.encode()).hexdigest()
class Ledger:
 def __init__(self,path,clock=time.time,fixture_key=None):
  self.path,self.clock=path,clock; self.fixture_key=fixture_key or secrets.token_bytes(32)
  with self.tx() as c:
   c.executescript("""CREATE TABLE IF NOT EXISTS policy(version INTEGER PRIMARY KEY, body TEXT NOT NULL, actor TEXT NOT NULL, reason TEXT NOT NULL, created INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, token_hash TEXT UNIQUE NOT NULL, verified INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS trials(user TEXT PRIMARY KEY);
   CREATE TABLE IF NOT EXISTS lots(id TEXT PRIMARY KEY,user TEXT NOT NULL,kind TEXT NOT NULL,remaining INTEGER NOT NULL CHECK(remaining>=0),expiry INTEGER,source TEXT UNIQUE NOT NULL);
   CREATE TABLE IF NOT EXISTS intents(id TEXT PRIMARY KEY,user TEXT NOT NULL,placement TEXT NOT NULL,expiry INTEGER NOT NULL,used INTEGER NOT NULL DEFAULT 0);
   CREATE TABLE IF NOT EXISTS rewards(tx TEXT PRIMARY KEY,user TEXT NOT NULL,intent TEXT UNIQUE NOT NULL,day TEXT NOT NULL,at INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS purchases(tx TEXT PRIMARY KEY,user TEXT NOT NULL,sku TEXT NOT NULL,amount INTEGER NOT NULL,expiry INTEGER,at INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS reservations(id TEXT PRIMARY KEY,user TEXT NOT NULL,action TEXT NOT NULL,credits INTEGER NOT NULL,status TEXT NOT NULL,expiry INTEGER NOT NULL,day TEXT NOT NULL,version INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS allocations(res TEXT NOT NULL,lot TEXT NOT NULL,amount INTEGER NOT NULL,PRIMARY KEY(res,lot));
   CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY AUTOINCREMENT,kind TEXT NOT NULL,actor TEXT NOT NULL,ref TEXT NOT NULL,at INTEGER NOT NULL);""")
   c.execute("INSERT OR IGNORE INTO policy VALUES(1,?,?,?,?)",(canon(DEFAULT),"bootstrap","safe defaults",int(self.clock())))
 @contextmanager
 def tx(self):
  c=sqlite3.connect(self.path,timeout=10,isolation_level=None); c.row_factory=sqlite3.Row
  c.execute("PRAGMA busy_timeout=10000"); c.execute("BEGIN IMMEDIATE")
  try: yield c; c.commit()
  except: c.rollback(); raise
  finally: c.close()
 def now(self): return int(self.clock())
 def current(self,c):
  r=c.execute("SELECT * FROM policy ORDER BY version DESC LIMIT 1").fetchone()
  try: p=validate(json.loads(r["body"])); valid=True
  except (ValueError,Error): p=copy.deepcopy(DEFAULT); valid=False
  return {"version":r["version"],"policy":p,"valid":valid}
 def config(self):
  with self.tx() as c:return self.current(c)
 def set_config(self,body,version,reason,actor="admin"):
  p=validate(body)
  if type(version)is not int or type(reason)is not str or not 5<=len(reason.strip())<=200: raise Error("Version and reason required")
  with self.tx() as c:
   cur=self.current(c)
   if cur["version"]!=version: raise Error("Stale version, reload",409)
   c.execute("INSERT INTO policy VALUES(?,?,?,?,?)",(version+1,canon(p),actor,reason.strip(),self.now()))
   return self.current(c)
 def rollback(self,target,version,reason):
  if type(target)is not int or type(reason)is not str or not 5<=len(reason.strip())<=150: raise Error("Version and reason required")
  with self.tx() as c:
   row=c.execute("SELECT body FROM policy WHERE version=?",(target,)).fetchone()
   if row is None:raise Error("Version not found",404)
   p=validate(json.loads(row["body"]))
  return self.set_config(p,version,"Rollback "+str(target)+": "+reason)
 def audit(self):
  with self.tx() as c:
   return [dict(r) for r in c.execute("SELECT version,actor,reason,created FROM policy ORDER BY version DESC LIMIT 50")]
 def add_user(self,u):
  ident(u); tok=secrets.token_urlsafe(32)
  with self.tx() as c:
   try:c.execute("INSERT INTO users VALUES(?,?,1)",(u,tokenhash(tok)))
   except sqlite3.IntegrityError:raise Error("Already seeded; no token replacement",409)
  return tok
 def authenticate(self,token):
  if not token:return None
  with self.tx() as c:
   r=c.execute("SELECT id FROM users WHERE token_hash=? AND verified=1",(tokenhash(token),)).fetchone()
   return r["id"] if r else None
 def event(self,c,k,u,ref):c.execute("INSERT INTO events(kind,actor,ref,at) VALUES(?,?,?,?)",(k,u,ref,self.now()))
 def require_user(self,c,u):
  if not c.execute("SELECT 1 FROM users WHERE id=? AND verified=1",(u,)).fetchone():raise Error("Verified lab account required",401)
 def lot(self,c,u,kind,amt,expiry,source):
  c.execute("INSERT INTO lots VALUES(?,?,?,?,?,?)",(secrets.token_hex(12),u,kind,amt,expiry,source))
 def balance_in(self,c,u):
  return c.execute("SELECT COALESCE(SUM(remaining),0) FROM lots WHERE user=? AND (expiry IS NULL OR expiry>?)",(u,self.now())).fetchone()[0]
 def status(self,u,include_policy=False):
  with self.tx() as c:
   self.require_user(c,u); self.reap(c); cur=self.current(c)
   return {**({"policy":cur["policy"]} if include_policy else {}),"balance":self.balance_in(c,u),"trial_claimed":bool(c.execute("SELECT 1 FROM trials WHERE user=?",(u,)).fetchone()),"rewarded_today":c.execute("SELECT COUNT(*) FROM rewards WHERE user=? AND day=?",(u,period(self.now()))).fetchone()[0],"provider_enabled":cur["valid"] and cur["policy"]["provider_enabled"] and self.capacity(c,cur["policy"]),"version":cur["version"],"local_core_free":True}
 def capacity(self,c,p):
  d=period(self.now()); costs=[p["action_costs"][a] for a in ACTIONS if p["feature_enabled"][a]]
  if not costs:return False
  def used(where,args):return c.execute("SELECT COALESCE(SUM(credits),0) FROM reservations WHERE "+where,args).fetchone()[0]
  return used("day=?",(d,))+min(costs)<=p["global_daily_units"] and used("substr(day,1,7)=?",(d[:7],))+min(costs)<=p["global_monthly_units"]
 def require_online_policy(self,c,flag):
  cur=self.current(c); p=cur["policy"]
  if not cur["valid"] or not p["provider_enabled"] or not p[flag]:raise Error("AI unavailable; no credit charged or sold",503)
  if flag!="provider_enabled" and not self.capacity(c,p):raise Error("Global capacity reached; no new ads or sales",429)
  return cur,p
 def trial(self,u):
  with self.tx() as c:
   self.require_user(c,u); _,p=self.require_online_policy(c,"provider_enabled")
   if not self.capacity(c,p):raise Error("Global capacity reached; trial remains unclaimed",429)
   n=c.execute("INSERT OR IGNORE INTO trials VALUES(?)",(u,)).rowcount
   if n:self.lot(c,u,"trial",1,None,"trial:"+u);self.event(c,"trial",u,u)
   return {"granted":bool(n),"balance":self.balance_in(c,u)}
 def reward_intent(self,u,placement):
  with self.tx() as c:
   self.require_user(c,u);_,p=self.require_online_policy(c,"rewards_enabled")
   if placement not in p["placements"] or not p["placements"][placement]["enabled"]:raise Error("Placement unavailable",503)
   self.check_reward_cap(c,u,p)
   old=c.execute("SELECT id FROM intents WHERE user=? AND used=0 AND expiry>?",(u,self.now())).fetchone()
   if old:raise Error("Reward already pending",409)
   i=secrets.token_hex(16); c.execute("INSERT INTO intents VALUES(?,?,?,?,0)",(i,u,placement,self.now()+600))
   return {"intent":i,"expires":self.now()+600}
 def check_reward_cap(self,c,u,p):
  x=c.execute("SELECT COUNT(*) AS n, MAX(at) AS last FROM rewards WHERE user=? AND day=?",(u,period(self.now()))).fetchone()
  if x["n"]>=p["ads_per_day"]:raise Error("Daily reward cap",429)
  last=c.execute("SELECT MAX(at) FROM rewards WHERE user=?",(u,)).fetchone()[0]
  if last is not None and self.now()-last<p["cooldown_seconds"]:raise Error("Reward cooldown",429)
 def sign(self,b):return hmac.new(self.fixture_key,canon(b).encode(),hashlib.sha256).hexdigest()
 def verify(self,b,sig):
  if type(sig)is not str or not hmac.compare_digest(self.sign(b),sig):raise Error("Invalid LAB fixture signature",403)
 def reward(self,b,sig):
  strict(b,{"tx","intent","user","placement","amount"});self.verify(b,sig)
  for k in ["tx","intent","user","placement"]:ident(b[k])
  if type(b["amount"])is not int or b["amount"]!=1:raise Error("Invalid reward")
  with self.tx() as c:
   old=c.execute("SELECT * FROM rewards WHERE tx=?",(b["tx"],)).fetchone()
   if old:
    if old["user"]!=b["user"] or old["intent"]!=b["intent"]:raise Error("Replay mismatch",409)
    return {"granted":False,"duplicate":True}
   i=c.execute("SELECT * FROM intents WHERE id=?",(b["intent"],)).fetchone()
   if i is None or i["used"] or i["user"]!=b["user"] or i["placement"]!=b["placement"] or i["expiry"]<=self.now():raise Error("Invalid or used intent",409)
   # Valid in-flight grants survive configuration outage/limit changes. Cap was reserved at intent creation.
   c.execute("INSERT INTO rewards VALUES(?,?,?,?,?)",(b["tx"],b["user"],b["intent"],period(self.now()),self.now()))
   c.execute("UPDATE intents SET used=1 WHERE id=?",(b["intent"],))
   self.lot(c,b["user"],"reward",1,None,"reward:"+b["tx"]);self.event(c,"reward",b["user"],b["tx"])
   return {"granted":True,"duplicate":False}
 def purchase(self,b,sig):
  strict(b,{"tx","user","sku","state"});self.verify(b,sig)
  for k in ["tx","user","sku"]:ident(b[k])
  if b["state"]!="PURCHASED":raise Error("Pending/unverified: no entitlement",409)
  with self.tx() as c:
   self.require_user(c,b["user"])
   old=c.execute("SELECT * FROM purchases WHERE tx=?",(b["tx"],)).fetchone()
   if old:
    if old["user"]!=b["user"] or old["sku"]!=b["sku"]:raise Error("Replay mismatch",409)
    return {"granted":False,"duplicate":True}
   _,p=self.require_online_policy(c,"sales_enabled")
   g=next((k for k in ["pack","pass"] if p[k]["product_id"]==b["sku"]),None)
   if not g:raise Error("Unknown SKU")
   amt=p[g]["credits"]; expiry=self.now()+p[g]["days"]*DAY if g=="pass" else None
   c.execute("INSERT INTO purchases VALUES(?,?,?,?,?,?)",(b["tx"],b["user"],b["sku"],amt,expiry,self.now()))
   self.lot(c,b["user"],g,amt,expiry,"purchase:"+b["tx"]);self.event(c,"purchase_mock",b["user"],b["tx"])
   return {"granted":True,"credits":amt,"expires":expiry,"mock":True}
 def release(self,c,r,status):
  if r["status"]!="reserved":return
  c.execute("UPDATE lots SET remaining=remaining+(SELECT amount FROM allocations WHERE res=? AND lot=lots.id) WHERE id IN (SELECT lot FROM allocations WHERE res=?)",(r["id"],r["id"]))
  c.execute("UPDATE reservations SET status=? WHERE id=?",(status,r["id"]))
  self.event(c,status,r["user"],r["id"])
 def reap(self,c):
  for r in c.execute("SELECT * FROM reservations WHERE status='reserved' AND expiry<=?",(self.now(),)).fetchall():self.release(c,r,"expired")
 def reserve(self,u,i,action):
  ident(i)
  if action not in ACTIONS:raise Error("Invalid action")
  with self.tx() as c:
   self.require_user(c,u);self.reap(c)
   old=c.execute("SELECT * FROM reservations WHERE id=?",(i,)).fetchone()
   if old:
    if old["user"]!=u or old["action"]!=action:raise Error("Request id mismatch",409)
    return dict(old)
   cur,p=self.require_online_policy(c,"provider_enabled")
   if not p["feature_enabled"][action]:raise Error("Feature disabled",503)
   n=p["action_costs"][action]; day=period(self.now())
   if self.balance_in(c,u)<n:raise Error("Not enough credits",402)
   def usage(where,args):return c.execute("SELECT COALESCE(SUM(credits),0) FROM reservations WHERE "+where,args).fetchone()[0]
   if usage("day=?",(day,))+n>p["global_daily_units"] or usage("substr(day,1,7)=?",(day[:7],))+n>p["global_monthly_units"] or usage("day=? AND user=?",(day,u))+n>p["user_daily_units"]:raise Error("Capacity reached; no charge",429)
   c.execute("INSERT INTO reservations VALUES(?,?,?,?,?,?,?,?)",(i,u,action,n,"reserved",self.now()+120,day,cur["version"]))
   remain=n
   for l in c.execute("SELECT * FROM lots WHERE user=? AND remaining>0 AND (expiry IS NULL OR expiry>?) ORDER BY expiry IS NULL,expiry,rowid",(u,self.now())).fetchall():
    a=min(remain,l["remaining"]);c.execute("UPDATE lots SET remaining=remaining-? WHERE id=?",(a,l["id"]))
    c.execute("INSERT INTO allocations VALUES(?,?,?)",(i,l["id"],a));remain-=a
    if not remain:break
   assert remain==0
   self.event(c,"reserve",u,i)
   return dict(c.execute("SELECT * FROM reservations WHERE id=?",(i,)).fetchone())
 def finish(self,u,i,success):
  boolean(success)
  with self.tx() as c:
   self.reap(c);r=c.execute("SELECT * FROM reservations WHERE id=?",(i,)).fetchone()
   if r is None or r["user"]!=u:raise Error("Not found",404)
   if r["status"]=="reserved":
    if success and self.current(c)["policy"]["provider_enabled"]:
     c.execute("UPDATE reservations SET status='committed' WHERE id=?",(i,));self.event(c,"commit",u,i)
    else:self.release(c,r,"released")
   return dict(c.execute("SELECT * FROM reservations WHERE id=?",(i,)).fetchone())
 def metrics(self):
  with self.tx() as c:
   self.reap(c)
   counts={r["kind"]:r["n"] for r in c.execute("SELECT kind,COUNT(*) n FROM events GROUP BY kind")}
   outstanding=c.execute("SELECT COALESCE(SUM(remaining),0) FROM lots WHERE expiry IS NULL OR expiry>?",(self.now(),)).fetchone()[0]
   usage=c.execute("SELECT COALESCE(SUM(credits),0) FROM reservations WHERE day=?",(period(self.now()),)).fetchone()[0]
   held=c.execute("SELECT COALESCE(SUM(credits),0) FROM reservations WHERE status='reserved'").fetchone()[0]
   return {"lab":True,"day":period(self.now()),"events":counts,"outstanding_credits":outstanding+held,"available_credits":outstanding,"reserved_credits":held,"daily_units":usage,"earnings":None,"currency":None,"source":"Synthetic ledger; no provider or revenue connected"}
