"""Synthetic signed ID tokens and local fake code+PKCE provider. No network/accounts."""
import os,sys,tempfile,time,unittest,hashlib,json,copy
from dataclasses import dataclass
from urllib.parse import urlsplit,parse_qs
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import jwt
from cryptography.hazmat.primitives.asymmetric import rsa
from oidc_adapter import *
ORIGIN="https://cv.example.invalid"; ISS="https://linkedin.test.invalid"; AUD="synthetic-cv-oidc"
PROJECT="rafeeq-cv"; FISS="https://securetoken.google.com/"+PROJECT
ID_A="existing-Firebase-uid-A"; ID_B="existing-Firebase-uid-B"
def query(url):return {k:v[0] for k,v in parse_qs(urlsplit(url).query).items()}
def jwk(key,kid):
    n=key.public_key().public_numbers()
    return {"kty":"RSA","kid":kid,"alg":"RS256","use":"sig","n":u64(n.n.to_bytes((n.n.bit_length()+7)//8,"big")),"e":u64(n.e.to_bytes((n.e.bit_length()+7)//8,"big"))}
@dataclass
class User:
    uid:str
    disabled:bool=False
class App:project_id=PROJECT
class FakeAdmin:
    """Real synthetic Firebase JWT signature/issuer/audience checks; no Firebase service call."""
    def __init__(self):
        self.key=rsa.generate_private_key(public_exponent=65537,key_size=2048);self.users={u:User(u) for u in [ID_A,ID_B]};self.revoked=set();self.minted=[];self.created=[];self.fail_create=None;self.fail_mint=False
    def token(self,uid,**overrides):
        now=int(time.time());c=dict(iss=FISS,aud=PROJECT,sub=uid,uid=uid,iat=now,exp=now+3600,auth_time=now)
        c.update(overrides);return jwt.encode(c,self.key,algorithm="RS256")
    def verify_id_token(self,t,app,check_revoked):
        assert check_revoked
        c=jwt.decode(t,self.key.public_key(),algorithms=["RS256"],audience=PROJECT,issuer=FISS)
        if c["sub"] in self.revoked or self.users[c["sub"]].disabled:raise ValueError("revoked")
        return c
    def get_user(self,uid,app):return self.users[uid]
    def create_user(self,uid,app,**kwargs):
        assert not kwargs # no supplied email or provider/person data.
        if self.fail_create=="before" or uid in self.users:raise RuntimeError("cannot ascertain creation")
        self.created.append(uid);self.users[uid]=User(uid)
        if self.fail_create=="after":raise TimeoutError("synthetic commit then network failure")
        return self.users[uid]
    def create_custom_token(self,uid,app):
        if self.fail_mint:raise RuntimeError("mint failure")
        self.minted.append(uid);return jwt.encode({"uid":uid,"synthetic":True},self.key,algorithm="RS256").encode()
    def revoke_refresh_tokens(self,uid,app):self.revoked.add(uid)
    def update_user(self,uid,disabled,app):self.users[uid].disabled=disabled
class FakeProvider:
    def __init__(self,p):
        self.p=p;self.key=rsa.generate_private_key(public_exponent=65537,key_size=2048);self.altkey=rsa.generate_private_key(public_exponent=65537,key_size=2048)
        self.codes={};self.kid="current";self.calls=[]
    def issue(self,auth_url,sub="linkedin-sub-1",overrides=None,header=None,wrong_signature=False):
        q=query(auth_url);code=opaque();now=int(time.time());self.codes[code]=(q,sub,overrides or {},header or {},wrong_signature)
        return {"state":q["state"],"code":code}
    def json(self,url,form=None):
        self.calls.append((url,copy.deepcopy(form)))
        if url==self.p.jwks_uri:return {"keys":[jwk(self.key,self.kid)]}
        assert url==self.p.token_endpoint
        q,sub,overrides,header,bad=self.codes.pop(form["code"])
        assert challenge(form["code_verifier"])==q["code_challenge"]
        assert q["code_challenge_method"]=="S256" and form["client_secret"]==self.p.client_secret and form["redirect_uri"]==q["redirect_uri"] and form["client_id"]==q["client_id"]
        now=int(time.time());c=dict(iss=self.p.issuer,sub=sub,aud=self.p.client_id,iat=now,exp=now+120,nonce=q["nonce"],email="same@example.invalid",email_verified=True)
        c.update(overrides)
        if c.get("nonce") is None:c.pop("nonce",None)
        h={"kid":self.kid,**header}
        return {"id_token":jwt.encode(c,self.altkey if bad else self.key,algorithm="RS256",headers=h),"access_token":"synthetic-provider-access","refresh_token":"synthetic-provider-refresh"}

class Tests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.path=Path(self.tmp.name)/"broker.db";self.d=BrokerDb(str(self.path),os.urandom(32))
        self.admin=FakeAdmin();self.firebase=FirebaseAdminBoundary(self.admin,App())
        self.p=Provider("linkedin",ISS,ISS+"/authorization",ISS+"/token",ISS+"/jwks",AUD,"fixture-not-a-real-secret",ORIGIN+"/v2/auth/callback/linkedin",(),True)
        self.provider=FakeProvider(self.p);self.b=LinkedInBroker(self.d,self.firebase,self.p,ORIGIN,self.provider,custom_token_confirmed=True)
        self.a=self.admin.token(ID_A);self.other=self.admin.token(ID_B)
    def tearDown(self):self.d.db.close();self.tmp.cleanup()
    def err(self,status,code,fn):
        with self.assertRaises(ApiError) as m:fn()
        self.assertEqual((m.exception.status,m.exception.code),(status,code))
    def flow(self,mode="link",client="web",token=None,sub="linkedin-sub-1",overrides=None,header=None,bad=False):
        app_verifier=secrets.token_urlsafe(64);token=self.a if mode=="link" and token is None else token
        prepared=self.b.prepare(client,challenge(app_verifier),mode,token,"CREATE_NEW_ACCOUNT" if mode=="register" else None);launch=query(prepared["browserUrl"])["launch"];flow=self.b.begin_browser(launch)
        cb=self.provider.issue(flow["authorizationUrl"],sub,overrides,header,bad)
        return app_verifier,launch,flow,cb
    def grant(self,mode="link",client="web",token=None,sub="linkedin-sub-1",overrides=None,header=None,bad=False):
        v,l,f,cb=self.flow(mode,client,token,sub,overrides,header,bad)
        x=self.b.callback(cb,f["binding"]);return query(x["redirect"])["grant"],v
    def link(self,uid=ID_A,sub="linkedin-sub-1",client="web"):
        t=self.admin.token(uid);g,v=self.grant("link",client,t,sub)
        self.assertEqual(self.b.redeem(client,g,v,t),{"uid":uid,"linked":True})
    def test_preserve_existing_uid_and_shared_across_web_android(self):
        self.link()
        for platform in ["web","android"]:
            g,v=self.grant("sign_in",platform)
            output=self.b.redeem(platform,g,v);self.assertEqual(output["uid"],ID_A)
            claims=jwt.decode(output["firebaseCustomToken"],self.admin.key.public_key(),algorithms=["RS256"])
            self.assertEqual(claims["uid"],ID_A)
        self.assertEqual(self.admin.minted,[ID_A,ID_A]);self.assertEqual(len(self.admin.users),2)
    def test_new_linkedin_unlinked_never_mints_or_creates_parallel_user(self):
        g,v=self.grant("sign_in")
        self.err(409,"linkedin_not_linked_use_existing_google_account",lambda:self.b.redeem("web",g,v))
        self.assertEqual(self.admin.minted,[]);self.assertEqual(len(self.admin.users),2)
    def test_firebase_wrong_project_and_revoked(self):
        bad=self.admin.token(ID_A,aud="other")
        self.err(401,"invalid_or_revoked_firebase_token",lambda:self.firebase.verify(bad))
        self.admin.revoked.add(ID_A)
        self.err(401,"invalid_or_revoked_firebase_token",lambda:self.b.prepare("web",challenge(opaque()),"link",self.a))
    def test_recent_reauth_required_start_and_finish(self):
        stale=self.admin.token(ID_A,auth_time=int(time.time())-301)
        self.err(401,"fresh_firebase_reauthentication_required",lambda:self.b.prepare("web",challenge(opaque()),"link",stale))
        g,v=self.grant();self.err(401,"fresh_firebase_reauthentication_required",lambda:self.b.redeem("web",g,v,stale))
    def test_link_session_uid_must_match(self):
        g,v=self.grant();self.err(403,"link_account_mismatch",lambda:self.b.redeem("web",g,v,self.other))
        self.assertEqual(self.d.row("SELECT count(*) FROM links")[0],0)
    def test_different_email_not_merge_duplicate_link_rejected(self):
        self.link();g,v=self.grant("link",token=self.other)
        self.err(409,"linkedin_identity_already_linked",lambda:self.b.redeem("web",g,v,self.other))
        g,v=self.grant("link",token=self.a,sub="another-sub")
        self.err(409,"different_linkedin_identity_already_linked",lambda:self.b.redeem("web",g,v,self.a))
    def test_same_email_different_subject_no_automatic_merge(self):
        self.link(ID_A,"sub-a");self.link(ID_B,"sub-b")
        for uid,sub in [(ID_A,"sub-a"),(ID_B,"sub-b")]:
            g,v=self.grant("sign_in",sub=sub);self.assertEqual(self.b.redeem("web",g,v)["uid"],uid)
    def test_pkce_state_nonce_and_binding(self):
        v,l,f,cb=self.flow()
        q=query(f["authorizationUrl"])
        self.assertEqual(q["scope"],"openid profile email")
        self.assertEqual(q["code_challenge_method"],"S256");self.assertTrue(token_ok(q["state"]));self.assertTrue(token_ok(q["nonce"]))
        self.err(401,"invalid_callback",lambda:self.b.callback(cb,opaque()))
        self.err(401,"invalid_callback",lambda:self.b.callback({**cb,"state":opaque()},f["binding"]))
        x=self.b.callback(cb,f["binding"]);g=query(x["redirect"])["grant"]
        self.assertNotIn("firebaseCustomToken",x);self.assertNotIn("fixture-not-a-real-secret",x["redirect"])
        self.err(401,"invalid_callback",lambda:self.b.callback(cb,f["binding"]))
        self.err(401,"invalid_launch",lambda:self.b.begin_browser(l))
        self.err(401,"invalid_grant",lambda:self.b.redeem("web",g,opaque(),self.a))
        self.err(401,"invalid_grant",lambda:self.b.redeem("android",g,v,self.a))
        self.assertTrue(self.b.redeem("web",g,v,self.a)["linked"])
        self.err(401,"invalid_grant",lambda:self.b.redeem("web",g,v,self.a))
        self.assertTrue("HttpOnly" in binding_cookie(f["binding"]) and "Secure" in binding_cookie(f["binding"]))
    def test_invalid_token_signature(self):
        self.err(401,"invalid_id_token",lambda:self.grant(bad=True))
    def test_nonce_required_and_exact(self):
        self.err(401,"invalid_id_token_nonce_or_subject",lambda:self.grant(overrides={"nonce":"another"}))
        self.err(401,"invalid_id_token",lambda:self.grant(overrides={"nonce":None}))
    def test_issuer_audience_and_expiry(self):
        now=int(time.time())
        for o in [{"iss":"https://evil.invalid"},{"aud":"other"},{"exp":now-60},{"iat":now+600}]:
            self.err(401,"invalid_id_token",lambda o=o:self.grant(overrides=o))
    def test_authorization_party_multiple_audience(self):
        self.err(401,"invalid_authorized_party",lambda:self.grant(overrides={"aud":[AUD,"other"]}))
        g,v=self.grant(overrides={"aud":[AUD,"other"],"azp":AUD});self.assertTrue(self.b.redeem("web",g,v,self.a)["linked"])
    def test_reject_untrusted_key_url_header_and_unknown_kid(self):
        self.err(401,"invalid_id_token",lambda:self.grant(header={"jku":"https://evil.invalid/key"}))
        self.err(401,"unknown_signing_key",lambda:self.grant(header={"kid":"notfound"}))
    def test_at_hash_binding(self):
        self.err(401,"invalid_token_binding",lambda:self.grant(overrides={"at_hash":"invalid"}))
        g,v=self.grant(overrides={"at_hash":u64(hashlib.sha256(b"synthetic-provider-access").digest()[:16])});self.assertTrue(self.b.redeem("web",g,v,self.a)["linked"])
    def test_wrong_callback_issuer_and_duplicate_query(self):
        v,l,f,cb=self.flow()
        self.err(401,"callback_issuer_mismatch",lambda:self.b.callback({**cb,"iss":"https://evil.invalid"},f["binding"]))
        self.err(400,"duplicate_callback_parameter",lambda:callback_query("code=a&code=b&state=c"))
    def test_cancel_consumes_flow_and_no_exchange(self):
        v,l,f,cb=self.flow();count=len(self.provider.calls)
        self.err(401,"provider_cancelled",lambda:self.b.callback({"state":cb["state"],"error":"user_cancelled_login"},f["binding"]))
        self.assertEqual(len(self.provider.calls),count)
        self.err(401,"invalid_callback",lambda:self.b.callback(cb,f["binding"]))
    def test_expired_flow_and_grant(self):
        v,l,f,cb=self.flow();self.d.db.execute("UPDATE flows SET expiry=0")
        self.err(401,"invalid_callback",lambda:self.b.callback(cb,f["binding"]))
        g,v=self.grant();self.d.db.execute("UPDATE grants SET expiry=0")
        self.err(401,"invalid_grant",lambda:self.b.redeem("web",g,v,self.a))
    def test_deleted_or_disabled_firebase_uid_not_recreated(self):
        self.link();g,v=self.grant("sign_in");del self.admin.users[ID_A]
        self.err(401,"firebase_account_not_available",lambda:self.b.redeem("web",g,v))
        self.assertEqual(self.admin.minted,[])
    def test_deletion_blocks_broker_first_and_disables_user(self):
        self.link();g,v=self.grant("sign_in")
        out=self.b.begin_deletion(self.a,"DELETE_ACCOUNT")
        self.assertTrue(self.admin.users[ID_A].disabled);self.assertIn(ID_A,self.admin.revoked);self.assertGreaterEqual(out["deleteAuthUserNotBefore"],int(time.time())+3718)
        self.err(401,"account_deletion_pending",lambda:self.b.redeem("web",g,v));self.assertEqual(self.admin.minted,[])
    def test_firebase_revoke_requires_recent_token(self):
        self.assertEqual(self.firebase.revoke_all(self.a),{"ok":True})
        self.err(401,"invalid_or_revoked_firebase_token",lambda:self.firebase.verify(self.a))
    def test_actual_discovery_issuer_pinned_no_undocumented_alias(self):
        p=configured_provider(ORIGIN,{"CV_LINKEDIN_BROKER_ENABLED":"1","CV_LINKEDIN_CLIENT_ID":"fixture","CV_LINKEDIN_CLIENT_SECRET":"fixture","CV_LINKEDIN_PKCE_NONCE_CONFIRMED":"1"})
        self.assertEqual(p.issuer,"https://www.linkedin.com/oauth")
        self.assertEqual(p.issuer_aliases,())
        self.assertEqual(p.redirect_uri,ORIGIN+"/v2/auth/callback/linkedin")
    def test_provider_and_custom_token_gates(self):
        self.assertIsNone(configured_provider(ORIGIN,{}))
        self.err(503,"provider_not_enabled",lambda:configured_provider(ORIGIN,{"CV_LINKEDIN_BROKER_ENABLED":"1","CV_LINKEDIN_CLIENT_ID":"x","CV_LINKEDIN_CLIENT_SECRET":"test"}))
        blocked=LinkedInBroker(self.d,self.firebase,self.p,ORIGIN,self.provider,False)
        self.err(503,"linkedin_broker_not_enabled",lambda:blocked.prepare("web",challenge(opaque()),"sign_in"))
    def test_concurrent_grant_only_one_consumes(self):
        self.link();g,v=self.grant("sign_in")
        def get():
            try:self.b.redeem("web",g,v);return "ok"
            except ApiError as e:return e.code
        with ThreadPoolExecutor(2) as ex:r=list(ex.map(lambda _:get(),[1,2]))
        self.assertCountEqual(r,["ok","invalid_grant"]);self.assertEqual(self.admin.minted,[ID_A])
    def test_no_raw_subject_email_token_or_secret_at_rest(self):
        self.link();self.d.db.execute("PRAGMA wal_checkpoint(TRUNCATE)")
        data=self.path.read_bytes()
        for secret in [b"linkedin-sub-1",b"same@example.invalid",b"synthetic-provider-access",b"synthetic-provider-refresh",b"fixture-not-a-real-secret"]:
            self.assertNotIn(secret,data)
    def wsgi(self,method,path,body=None,headers=None,query_string="",scheme="https"):
        import io
        from http_contract import Router
        raw=json.dumps(body).encode() if body is not None else b""
        env={"wsgi.url_scheme":scheme,"REQUEST_METHOD":method,"PATH_INFO":path,"QUERY_STRING":query_string,"CONTENT_TYPE":"application/json","CONTENT_LENGTH":str(len(raw)),"wsgi.input":io.BytesIO(raw)}
        env.update(headers or {})
        result={}
        def start(status,hdr):result.update(status=int(status.split(" ")[0]),headers=dict(hdr))
        result["body"]=b"".join(Router(self.b)(env,start));return result
    def test_wsgiroute_web_end_to_end_and_headers(self):
        v=secrets.token_urlsafe(64);headers={"HTTP_ORIGIN":ORIGIN,"HTTP_AUTHORIZATION":"Bearer "+self.a}
        a=self.wsgi("POST","/v2/auth/linkedin/prepare",{"client":"web","challenge":challenge(v),"mode":"link"},headers)
        self.assertEqual(a["status"],200);u=json.loads(a["body"])["browserUrl"]
        b=self.wsgi("GET","/v2/auth/linkedin/browser",query_string=urlsplit(u).query)
        self.assertEqual(b["status"],303);cookie=b["headers"]["Set-Cookie"].split(";")[0]
        cb=self.provider.issue(b["headers"]["Location"])
        c=self.wsgi("GET","/v2/auth/callback/linkedin",headers={"HTTP_COOKIE":cookie},query_string=urlencode(cb))
        self.assertEqual(c["status"],303);self.assertEqual(c["headers"]["Referrer-Policy"],"no-referrer");self.assertEqual(c["headers"]["Cache-Control"],"no-store")
        self.assertTrue(c["headers"]["Location"].startswith(ORIGIN+"/auth-complete?grant="))
        g=query(c["headers"]["Location"])["grant"]
        d=self.wsgi("POST","/v2/auth/linkedin/redeem",{"client":"web","grant":g,"verifier":v},headers)
        self.assertEqual(d["status"],200);self.assertEqual(json.loads(d["body"])["uid"],ID_A)
    def test_wsgiroute_csrf_plain_http_and_duplicate_cookie(self):
        v=opaque()
        bad=self.wsgi("POST","/v2/auth/linkedin/prepare",{"client":"web","challenge":challenge(v),"mode":"sign_in"},{"HTTP_ORIGIN":"https://evil.invalid"})
        self.assertEqual(bad["status"],403)
        http=self.wsgi("POST","/v2/auth/linkedin/prepare",{"client":"android","challenge":challenge(v),"mode":"sign_in"},scheme="http")
        self.assertEqual(http["status"],403)
        badcookie=self.wsgi("GET","/v2/auth/callback/linkedin",headers={"HTTP_COOKIE":"__Host-cv_oidc=a; __Host-cv_oidc=b"})
        self.assertEqual(badcookie["status"],401)
    def test_registration_gate_explicit_and_no_implicit_signup(self):
        self.err(503,"linkedin_registration_not_enabled",lambda:self.grant("register"))
        self.b.allow_registration=True
        self.err(400,"explicit_new_account_confirmation_required",lambda:self.b.prepare("web",challenge(opaque()),"register"))
        g,v=self.grant("register")
        self.err(400,"explicit_new_account_confirmation_required",lambda:self.b.redeem("web",g,v))
        out=self.b.redeem("web",g,v,confirmation="CREATE_NEW_ACCOUNT")
        uid=out["uid"];self.assertTrue(out["created"]);self.assertRegex(uid,r"^cvli_[0-9a-f]{32}$")
        self.assertEqual(self.admin.created,[uid]);self.assertEqual(self.admin.minted,[uid])
        self.assertEqual(self.d.row("SELECT uid,status FROM provisions")["status"],"complete")
        g2,v2=self.grant("sign_in","android");self.assertEqual(self.b.redeem("android",g2,v2)["uid"],uid)
        g3,v3=self.grant("register")
        self.err(409,"linkedin_already_registered_sign_in",lambda:self.b.redeem("web",g3,v3,confirmation="CREATE_NEW_ACCOUNT"))
        self.assertEqual(self.admin.created,[uid])
    def test_concurrent_registration_only_one_firebase_uid(self):
        self.b.allow_registration=True;g1,v1=self.grant("register");g2,v2=self.grant("register")
        def go(gv):
            try:return self.b.redeem("web",*gv,confirmation="CREATE_NEW_ACCOUNT")
            except ApiError as e:return e.code
        with ThreadPoolExecutor(2) as ex:res=list(ex.map(go,[(g1,v1),(g2,v2)]))
        self.assertEqual(len([x for x in res if isinstance(x,dict)]),1);self.assertEqual(len(self.admin.created),1)
        self.assertEqual(self.d.row("SELECT count(*) FROM provisions")[0],1)
    def test_provisioning_ambiguous_commit_no_retry_no_token_and_reconcile(self):
        self.b.allow_registration=True;self.admin.fail_create="after";g,v=self.grant("register")
        self.err(409,"firebase_provisioning_reconciliation_required",lambda:self.b.redeem("web",g,v,confirmation="CREATE_NEW_ACCOUNT"))
        row=self.d.row("SELECT * FROM provisions");uid=row["uid"];self.assertEqual(row["status"],"needs_reconciliation")
        self.assertIn(uid,self.admin.users);self.assertEqual(self.admin.minted,[]);self.assertEqual(self.b.reconciliation_summary(),{"pending":1})
        self.admin.fail_create=None;g2,v2=self.grant("register")
        self.err(409,"firebase_provisioning_reconciliation_required",lambda:self.b.redeem("web",g2,v2,confirmation="CREATE_NEW_ACCOUNT"))
        self.assertEqual(self.admin.created,[uid])
        g3,v3=self.grant("sign_in")
        self.err(409,"linkedin_not_linked_use_existing_google_account",lambda:self.b.redeem("web",g3,v3))
        g4,v4=self.grant("link",token=self.a)
        self.err(409,"firebase_provisioning_reconciliation_required",lambda:self.b.redeem("web",g4,v4,self.a))
    def test_failed_provision_before_create_reserved_no_unverified_adoption(self):
        self.b.allow_registration=True;self.admin.fail_create="before";g,v=self.grant("register")
        self.err(409,"firebase_provisioning_reconciliation_required",lambda:self.b.redeem("web",g,v,confirmation="CREATE_NEW_ACCOUNT"))
        self.assertEqual(self.admin.created,[]);self.assertEqual(self.admin.minted,[])
        self.assertEqual(self.d.row("SELECT status FROM provisions")[0],"needs_reconciliation")
    def test_uid_collision_never_adopts_existing_user(self):
        import unittest.mock
        self.b.allow_registration=True;uid="cvli_"+"1"*32;self.admin.users[uid]=User(uid)
        g,v=self.grant("register")
        with unittest.mock.patch("oidc_adapter.new_id",return_value="11111111-1111-1111-1111-111111111111"):
            self.err(409,"firebase_provisioning_reconciliation_required",lambda:self.b.redeem("web",g,v,confirmation="CREATE_NEW_ACCOUNT"))
        self.assertEqual(self.admin.minted,[]);self.assertEqual(self.d.row("SELECT status FROM provisions")[0],"needs_reconciliation")
    def test_completed_provision_mint_failure_later_signin_same_uid(self):
        self.b.allow_registration=True;self.admin.fail_mint=True;g,v=self.grant("register")
        self.err(502,"firebase_token_unavailable",lambda:self.b.redeem("web",g,v,confirmation="CREATE_NEW_ACCOUNT"))
        uid=self.d.row("SELECT uid FROM links")[0];self.assertEqual(self.admin.created,[uid]);self.admin.fail_mint=False
        g,v=self.grant("sign_in");self.assertEqual(self.b.redeem("web",g,v)["uid"],uid)
    def test_deleted_new_linkedin_cannot_reregister(self):
        self.b.allow_registration=True;g,v=self.grant("register");uid=self.b.redeem("web",g,v,confirmation="CREATE_NEW_ACCOUNT")["uid"]
        self.b.begin_deletion(self.admin.token(uid),"DELETE_ACCOUNT")
        self.err(401,"account_deletion_pending",lambda:self.grant("register"))
        self.assertEqual(self.admin.created,[uid])
if __name__=="__main__":unittest.main(verbosity=2)
