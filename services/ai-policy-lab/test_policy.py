import unittest,tempfile,copy,threading,json,urllib.request,urllib.error
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from http.server import ThreadingHTTPServer
from policy import Ledger,DEFAULT,Error,DAY
from server import make_handler
class Test(unittest.TestCase):
 def setUp(self):
  self.dir=tempfile.TemporaryDirectory();self.t=1766764800;self.db=Ledger(Path(self.dir.name)/"test.sqlite",lambda:self.t,b"synthetic-test-only")
  self.u="user-test-a";self.token=self.db.add_user(self.u);self.other="user-test-b";self.other_token=self.db.add_user(self.other)
  self.p=copy.deepcopy(DEFAULT)
 def tearDown(self):self.dir.cleanup()
 def enable(self,**kw):
  self.p.update({"provider_enabled":True,"rewards_enabled":True,"sales_enabled":True,**kw});self.p["placements"]["android"]["enabled"]=True
  return self.db.set_config(self.p,self.db.config()["version"],"test fixture")
 def expect(self,status,fn,*a):
  with self.assertRaises(Error) as e:fn(*a)
  self.assertEqual(e.exception.status,status)
 def reward(self,tx="reward1"):
  i=self.db.reward_intent(self.u,"android")
  b={"tx":tx,"intent":i["intent"],"user":self.u,"placement":"android","amount":1}
  return b,self.db.sign(b)
 def buy(self,tx="buy1",sku="lab_credit10",user=None,state="PURCHASED"):
  b={"tx":tx,"user":user or self.u,"sku":sku,"state":state}
  return b,self.db.sign(b)
 def test_default_denied(self):
  self.expect(503,self.db.trial,self.u);self.expect(503,self.db.purchase,*self.buy());self.assertEqual(self.db.status(self.u)["balance"],0); self.assertIsNone(self.db.metrics()["earnings"])
 def test_trial_once_concurrent(self):
  self.enable()
  with ThreadPoolExecutor(max_workers=8) as e:r=list(e.map(lambda _:self.db.trial(self.u),range(16)))
  self.assertEqual(sum(x["granted"] for x in r),1);self.assertEqual(self.db.status(self.u)["balance"],1)
  self.expect(401,self.db.trial,"unknown")
 def test_reward_cap_replay_cooldown(self):
  self.enable();b,s=self.reward();self.assertTrue(self.db.reward(b,s)["granted"]);self.assertTrue(self.db.reward(b,s)["duplicate"])
  self.expect(429,self.db.reward_intent,self.u,"android")
  for i in range(2):
   self.t+=301;self.db.reward(*self.reward("reward"+str(i+2)))
  self.t+=301;self.expect(429,self.db.reward_intent,self.u,"android")
  self.t+=DAY;self.db.reward(*self.reward("newday"));self.assertEqual(self.db.status(self.u)["balance"],4)
 def test_reward_signature_mismatch_and_inflight(self):
  self.enable();b,s=self.reward();self.expect(403,self.db.reward,b,"bad")
  bad={**b,"user":self.other};self.expect(409,self.db.reward,bad,self.db.sign(bad))
  self.expect(409,self.db.reward_intent,self.u,"android");self.p["provider_enabled"]=False;self.db.set_config(self.p,2,"provider outage")
  self.assertTrue(self.db.reward(b,s)["granted"]);self.assertEqual(self.db.status(self.u)["balance"],1)
  self.expect(503,self.db.reward_intent,self.u,"android")
 def test_web_not_enabled(self):
  self.enable();self.expect(503,self.db.reward_intent,self.u,"web");self.p["placements"]["web"]["enabled"]=True;self.expect(400,self.db.set_config,self.p,2,"forbidden web")
 def test_pending_and_cross_user_replay(self):
  self.enable();self.expect(409,self.db.purchase,*self.buy(state="PENDING"));self.assertEqual(self.db.status(self.u)["balance"],0)
  self.db.purchase(*self.buy());self.assertTrue(self.db.purchase(*self.buy())["duplicate"]);self.expect(409,self.db.purchase,*self.buy(user=self.other));self.assertEqual(self.db.status(self.u)["balance"],10)
 def test_pass_expiration_and_lot_preference(self):
  self.enable();self.db.purchase(*self.buy());self.db.purchase(*self.buy("pass1","lab_pass30"))
  self.assertEqual(self.db.status(self.u)["balance"],45)
  self.db.reserve(self.u,"a","draft");self.db.finish(self.u,"a",True)
  self.t+=31*DAY;self.assertEqual(self.db.status(self.u)["balance"],10)
 def test_reserve_concurrency_and_duplicate(self):
  self.enable();self.db.trial(self.u)
  def run(i):
   try:return self.db.reserve(self.u,"id"+str(i),"paragraph")["status"]
   except Error as e:return e.status
  with ThreadPoolExecutor(max_workers=10) as e:r=list(e.map(run,range(20)))
  self.assertEqual(r.count("reserved"),1);self.assertEqual(r.count(402),19)
  i="id"+str(r.index("reserved"));self.assertEqual(self.db.reserve(self.u,i,"paragraph")["status"],"reserved")
  self.expect(409,self.db.reserve,self.u,i,"bullets");self.expect(409,self.db.reserve,self.other,i,"paragraph")
  self.db.finish(self.u,i,True);self.db.finish(self.u,i,False);self.assertEqual(self.db.status(self.u)["balance"],0)
 def test_failure_expire_refund(self):
  self.enable();self.db.trial(self.u);self.db.reserve(self.u,"x","paragraph");self.db.finish(self.u,"x",False);self.db.finish(self.u,"x",False)
  self.assertEqual(self.db.status(self.u)["balance"],1);self.db.reserve(self.u,"y","paragraph");self.t+=121;self.assertEqual(self.db.status(self.u)["balance"],1)
  self.assertEqual(self.db.finish(self.u,"y",True)["status"],"expired")
 def test_provider_turnoff_refunds(self):
  self.enable();self.db.trial(self.u);self.db.reserve(self.u,"x","paragraph");self.p["provider_enabled"]=False;self.db.set_config(self.p,2,"provider outage")
  self.assertEqual(self.db.finish(self.u,"x",True)["status"],"released");self.assertEqual(self.db.status(self.u)["balance"],1)
 def test_global_budget_failure_attempt_counts(self):
  self.enable(global_daily_units=3,user_daily_units=3);self.db.purchase(*self.buy());self.db.reserve(self.u,"a","draft");self.db.finish(self.u,"a",False);self.expect(429,self.db.reserve,self.u,"b","paragraph")
  self.assertEqual(self.db.status(self.u)["balance"],10)
 def test_policy_revisions_and_invalid(self):
  self.enable();self.expect(409,self.db.set_config,self.p,1,"stale revision")
  for k,v in [("trial_credits",2),("reward_credits",True),("local_core_free",False),("model","other"),("global_daily_units",0),("ads_per_day",99)]:
   p=copy.deepcopy(self.p);p[k]=v;self.expect(400,self.db.set_config,p,2,"invalid value")
  self.db.rollback(1,2,"restore safe");self.assertEqual(self.db.config()["version"],3);self.assertFalse(self.db.config()["policy"]["provider_enabled"]);self.assertEqual(len(self.db.audit()),3)
 def test_corrupt_policy_fails_closed(self):
  self.enable()
  with self.db.tx() as c:c.execute("INSERT INTO policy VALUES(3,'bad','test','corrupt',0)")
  self.assertFalse(self.db.config()["valid"]);self.expect(503,self.db.trial,self.u);self.assertTrue(self.db.status(self.u)["local_core_free"])
 def test_user_token(self):
  self.assertEqual(self.db.authenticate(self.token),self.u);self.assertIsNone(self.db.authenticate("other"));self.expect(409,self.db.add_user,self.u)
 def test_concurrent_duplicate_reward_and_purchase(self):
  self.enable();b,s=self.reward()
  with ThreadPoolExecutor(max_workers=8) as e:r=list(e.map(lambda _:self.db.reward(b,s),range(15)))
  self.assertEqual(sum(x["granted"] for x in r),1)
  b,s=self.buy()
  with ThreadPoolExecutor(max_workers=8) as e:r=list(e.map(lambda _:self.db.purchase(b,s),range(15)))
  self.assertEqual(sum(x["granted"] for x in r),1);self.assertEqual(self.db.status(self.u)["balance"],11)
 def test_budget_disables_new_issuance(self):
  self.enable(global_daily_units=1,user_daily_units=1);self.db.trial(self.u);self.db.reserve(self.u,"once","paragraph");self.db.finish(self.u,"once",False)
  self.assertFalse(self.db.status(self.u)["provider_enabled"]);self.expect(429,self.db.reward_intent,self.u,"android");self.expect(429,self.db.purchase,*self.buy())
  self.expect(429,self.db.trial,self.other);self.assertFalse(self.db.status(self.other)["trial_claimed"]);self.assertEqual(self.db.status(self.u)["balance"],1)
 def test_persistence_and_expired_pass_release(self):
  self.enable();self.db.trial(self.u);self.db.purchase(*self.buy("pass1","lab_pass30"));self.t+=30*DAY-60
  self.db.reserve(self.u,"near-expiry","paragraph");self.t+=121
  reopened=Ledger(self.db.path,lambda:self.t,b"synthetic-test-only");self.assertEqual(reopened.status(self.u)["balance"],1)
  self.assertEqual(reopened.authenticate(self.token),self.u);self.assertFalse(reopened.trial(self.u)["granted"])
 def test_http_auth_and_run(self):
  self.enable();admin="test-admin-token-synthetic-long";server=ThreadingHTTPServer(("127.0.0.1",0),make_handler(self.db,admin));th=threading.Thread(target=server.serve_forever,daemon=True);th.start()
  base=f"http://127.0.0.1:{server.server_port}"
  def req(path,token=None,body=None):
   h={} if token is None else {"Authorization":"Bearer "+token}
   data=None if body is None else json.dumps(body).encode()
   if data:h["Content-Type"]="application/json"
   try:
    with urllib.request.urlopen(urllib.request.Request(base+path,data=data,headers=h),timeout=5) as r:return r.status,json.load(r)
   except urllib.error.HTTPError as e:return e.code,json.load(e)
  try:
   self.assertEqual(req("/lab/admin/policy",self.token)[0],403);self.assertEqual(req("/v2/ai/status")[0],401);self.assertEqual(req("/v2/ai/status",admin)[0],401)
   s=req("/v2/ai/status",self.token)[1];self.assertEqual(s["balance"],0);self.assertFalse(s["reward"]["web_available"])
   self.assertEqual(req("/v2/ai/trial",self.token,{} )[1]["balance"],1)
   body={"idempotency_key":"req1","action":"paragraph"}
   self.assertEqual(req("/v2/ai/run",self.token,{**body,"text":"Forbidden input"})[0],400)
   r=req("/v2/ai/run",self.token,body);self.assertEqual(r[1]["status"],"committed");self.assertTrue(r[1]["mock"]);self.assertEqual(req("/v2/ai/run",self.token,body)[1]["balance"],0)
   self.assertEqual(req("/v2/ai/run",self.other_token,body)[0],409);self.assertEqual(req("/v2/ai/settle",self.token,body)[0],404)
  finally:server.shutdown();server.server_close();th.join()
if __name__=="__main__":unittest.main(verbosity=2)
