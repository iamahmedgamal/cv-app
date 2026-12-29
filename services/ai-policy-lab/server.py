"""Loopback-only lab HTTP server. All provider integrations deliberately absent."""
import argparse,json,os,secrets,hmac,re,uuid
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse
from datetime import datetime,timedelta,timezone
from zoneinfo import ZoneInfo
from policy import Ledger,Error,strict,ident
ROOT=Path(__file__).resolve().parents[2]/"dashboard/ai-policy-lab"
def make_handler(db,admin):
 class Handler(BaseHTTPRequestHandler):
  def log_message(self,*args):pass # no token, CV or PII in log
  def reply(self,status,data):
   raw=json.dumps(data,ensure_ascii=False).encode();self.send_response(status);self.headers_common("application/json; charset=utf-8");self.send_header("Content-Length",str(len(raw)));self.end_headers();self.wfile.write(raw)
  def headers_common(self,mime):
   self.send_header("Content-Type",mime);self.send_header("Cache-Control","no-store");self.send_header("X-Content-Type-Options","nosniff");self.send_header("Referrer-Policy","no-referrer");self.send_header("Content-Security-Policy","default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
  def body(self):
   if self.headers.get("Content-Type","").split(";")[0]!="application/json":raise Error("JSON required",415)
   try:n=int(self.headers.get("Content-Length","0"))
   except ValueError:raise Error("Invalid body length")
   if not 0<n<=16384:raise Error("Body size invalid",413)
   try:
    def unique(pairs):
     x={}
     for k,v in pairs:
      if k in x:raise ValueError("duplicate key")
      x[k]=v
     return x
    a=json.loads(self.rfile.read(n),object_pairs_hook=unique,parse_constant=lambda _: (_ for _ in ()).throw(ValueError()))
   except (ValueError,UnicodeError):raise Error("Invalid JSON")
   if type(a)is not dict:raise Error("Object required")
   return a
  def auth(self,role):
   t=self.headers.get("Authorization","")
   if not t.startswith("Bearer "):raise Error("Authorization required",401)
   t=t[7:]
   if role=="admin":
    if not hmac.compare_digest(t,admin):raise Error("Admin required",403)
    return "admin"
   u=db.authenticate(t)
   if not u:raise Error("Verified account required",401)
   return u
  def safe_status(self,u):
   s=db.status(u,include_policy=True);p=s["policy"]
   local=datetime.fromtimestamp(db.now(),ZoneInfo("Africa/Cairo"))
   reset=(local+timedelta(days=1)).replace(hour=0,minute=0,second=0,microsecond=0).astimezone(timezone.utc).isoformat()
   avail=s["provider_enabled"]
   return {"version":s["version"],"balance":s["balance"],"trial_claimed":s["trial_claimed"],
    "reward":{"enabled":avail and p["rewards_enabled"] and p["placements"]["android"]["enabled"],"remaining_today":max(0,p["ads_per_day"]-s["rewarded_today"]),"reset_at":reset,"credit_amount":1,"web_available":False},
    "actions":{k:{"cost":v,"enabled":avail and p["feature_enabled"][k]} for k,v in p["action_costs"].items()},
    "provider":{"available":avail,"reason":None if avail else "AI unavailable; core editing/export stays available"},
    "offers":{"pack":{"credits":p["pack"]["credits"],"sku":p["pack"]["product_id"],"price_hypothesis_egp":p["pack"]["price_hypothesis_egp"]},"pass":{"credits":p["pass"]["credits"],"days":p["pass"]["days"],"sku":p["pass"]["product_id"],"price_hypothesis_egp":p["pass"]["price_hypothesis_egp"]},"mock_enabled":avail and p["sales_enabled"]},
    "local_core_free":True,"lab":True}
  def route(self):
   path=urlparse(self.path).path
   if not re.fullmatch(r"(127\.0\.0\.1|localhost):[0-9]{1,5}",self.headers.get("Host","")):raise Error("Loopback host required",403)
   if self.headers.get("Origin") not in (None,"http://"+self.headers.get("Host","")):raise Error("Origin denied",403)
   if self.command=="GET" and path in ["/","/app.js","/style.css"]:
    name={"/":"index.html","/app.js":"app.js","/style.css":"style.css"}[path];raw=(ROOT/name).read_bytes()
    self.send_response(200);self.headers_common({"/":"text/html; charset=utf-8","/app.js":"application/javascript; charset=utf-8","/style.css":"text/css; charset=utf-8"}[path]);self.send_header("Content-Length",str(len(raw)));self.end_headers();self.wfile.write(raw);return
   if path.startswith("/lab/admin/"):
    self.auth("admin")
    if self.command=="GET":
     if path=="/lab/admin/policy":return self.reply(200,db.config())
     if path=="/lab/admin/audit":return self.reply(200,{"items":db.audit()})
     if path=="/lab/admin/metrics":return self.reply(200,db.metrics())
    if self.command=="POST":
     b=self.body()
     if path=="/lab/admin/policy":
      strict(b,{"policy","expected_version","reason"});return self.reply(200,db.set_config(b["policy"],b["expected_version"],b["reason"]))
     if path=="/lab/admin/rollback":
      strict(b,{"target_version","expected_version","reason"});return self.reply(200,db.rollback(b["target_version"],b["expected_version"],b["reason"]))
     if path=="/lab/admin/seed-user":
      strict(b,{"uid"})
      try:
       if str(uuid.UUID(b["uid"]))!=b["uid"]:raise ValueError()
      except (ValueError,AttributeError,TypeError):raise Error("Canonical opaque account UUID required")
      return self.reply(201,{"token":db.add_user(b["uid"]),"uid":b["uid"],"lab":True})
     if path=="/lab/admin/mock-reward":
      strict(b,{"tx","intent","user","placement","amount"});return self.reply(200,db.reward(b,db.sign(b)))
     if path=="/lab/admin/mock-purchase":
      strict(b,{"tx","user","sku","state"});return self.reply(200,db.purchase(b,db.sign(b)))
   if path.startswith("/v2/ai/"):
    u=self.auth("user")
    if self.command=="GET" and path=="/v2/ai/status":return self.reply(200,self.safe_status(u))
    if self.command=="POST":
     b=self.body()
     if path=="/v2/ai/trial":strict(b,set());return self.reply(200,db.trial(u))
     if path=="/v2/ai/reward-intent":strict(b,{"placement"});return self.reply(200,db.reward_intent(u,b["placement"]))
     if path=="/v2/ai/run":
      strict(b,{"idempotency_key","action"})
      r=db.reserve(u,b["idempotency_key"],b["action"])
      # No free text input/output, no external provider. Success is synthetic only.
      if r["status"]=="reserved":r=db.finish(u,r["id"],True)
      return self.reply(200,{"request_id":r["id"],"action":r["action"],"credits":r["credits"],"status":r["status"],"mock":True,"balance":db.status(u)["balance"]})
   raise Error("Route not found",404)
  def handle_route(self):
   try:self.route()
   except Error as e:self.reply(e.status,{"error":str(e),"lab":True})
   except Exception:self.reply(500,{"error":"Lab failed safely; no external call","lab":True})
  do_GET=do_POST=handle_route
 return Handler
def main():
 p=argparse.ArgumentParser();p.add_argument("--db",required=True);p.add_argument("--port",type=int,default=8765);a=p.parse_args()
 t=os.environ.get("CVLINEO_LAB_ADMIN") or secrets.token_urlsafe(32)
 if len(t)<24:raise SystemExit("Minimum 24-character lab admin token")
 db=Ledger(a.db);print("Local lab http://127.0.0.1:"+str(a.port),flush=True);print("LAB ADMIN TOKEN (local only): "+t,flush=True)
 ThreadingHTTPServer(("127.0.0.1",a.port),make_handler(db,t)).serve_forever()
if __name__=="__main__":main()
