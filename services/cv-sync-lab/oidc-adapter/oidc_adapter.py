"""OIDC server-side boundary for CVLineo. NOT deployed; synthetic provider tests only.

Mount behind a reviewed HTTPS API; never expose the mock /lab/v2/session route.
This module intentionally emits no provider credentials, token, or CV content to logs.
"""
from dataclasses import dataclass, field
import base64, hashlib, hmac, json, os, re, secrets, time, uuid
from urllib.parse import urlencode,urlsplit,parse_qs
from urllib.request import Request, build_opener, HTTPSHandler, HTTPRedirectHandler
from urllib.error import URLError, HTTPError
import ssl
import jwt
import sqlite3, threading
from contextlib import contextmanager
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
class ApiError(Exception):
    def __init__(self,status,code):self.status=status;self.code=code
def check(condition,status,code):
    if not condition:raise ApiError(status,code)
def new_id():return str(uuid.uuid4())
def u64(v):return base64.urlsafe_b64encode(v).decode().rstrip("=")
def sha(v):return hashlib.sha256(v.encode()).hexdigest()

FLOW_TTL=300
LAUNCH_TTL=120
GRANT_TTL=60
REAUTH_AGE=300
TOKEN_RE=re.compile(r"^[A-Za-z0-9_-]{43}$")
VERIFIER_RE=re.compile(r"^[A-Za-z0-9._~-]{43,128}$")
MAX_PENDING_GLOBAL=1000
MAX_RESPONSE=65536

def opaque(): return secrets.token_urlsafe(32)
def challenge(verifier): return u64(hashlib.sha256(verifier.encode("ascii")).digest())
def token_ok(v): return isinstance(v,str) and TOKEN_RE.fullmatch(v) is not None
def verifier_ok(v): return isinstance(v,str) and VERIFIER_RE.fullmatch(v) is not None
def same(a,b): return isinstance(a,str) and isinstance(b,str) and hmac.compare_digest(a.encode(),b.encode())
def secure_url(url,allow_query=False):
    p=urlsplit(url)
    check(p.scheme=="https" and bool(p.hostname) and not p.username and not p.password and not p.fragment and (not p.query or allow_query),503,"bad_provider_configuration")
    return p
@dataclass(frozen=True)
class Provider:
    name:str
    issuer:str
    authorization_endpoint:str
    token_endpoint:str
    jwks_uri:str
    client_id:str
    client_secret:str=field(repr=False)
    redirect_uri:str=""
    issuer_aliases:tuple=()
    capability_confirmed:bool=False
    require_callback_issuer:bool=False

    def validate(self):
        check(self.capability_confirmed,503,"provider_not_enabled")
        check(isinstance(self.client_id,str) and 1<=len(self.client_id)<=512 and isinstance(self.client_secret,str) and len(self.client_secret)>=1,503,"provider_not_configured")
        for x in (self.issuer,self.authorization_endpoint,self.token_endpoint,self.jwks_uri,self.redirect_uri): secure_url(x)

def configured_provider(origin,env=None):
    """Only create entries for separately enabled, correctly provisioned applications."""
    env=os.environ if env is None else env; p=secure_url(origin)
    check(p.path in ("","/"),503,"bad_public_origin")
    origin=origin.rstrip("/")
    # Google already signs into Firebase; do not create a parallel Google OAuth client.
    if env.get("CV_LINKEDIN_BROKER_ENABLED")!="1": return None
    p=Provider("linkedin","https://www.linkedin.com/oauth","https://www.linkedin.com/oauth/v2/authorization",
              "https://www.linkedin.com/oauth/v2/accessToken","https://www.linkedin.com/oauth/openid/jwks",
              env.get("CV_LINKEDIN_CLIENT_ID",""),env.get("CV_LINKEDIN_CLIENT_SECRET",""),origin+"/v2/auth/callback/linkedin",
              (),env.get("CV_LINKEDIN_PKCE_NONCE_CONFIRMED")=="1",False)
    p.validate(); return p

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs): return None
class HttpsTransport:
    """Pinned HTTPS endpoints, OS trust, no redirects/implicit proxy-token forwarding."""
    def __init__(self):
        # Don't inherit arbitrary environment proxy URLs in this credential-bearing client.
        from urllib.request import ProxyHandler
        self.opener=build_opener(ProxyHandler({}),HTTPSHandler(context=ssl.create_default_context()),NoRedirect())
    def json(self,url,form=None):
        secure_url(url)
        req=Request(url,data=urlencode(form).encode() if form is not None else None,
                    headers={"Accept":"application/json",**({"Content-Type":"application/x-www-form-urlencoded"} if form is not None else {})},
                    method="POST" if form is not None else "GET")
        try:
            with self.opener.open(req,timeout=8) as r:
                raw=r.read(MAX_RESPONSE+1)
                check(len(raw)<=MAX_RESPONSE,502,"provider_response_size")
                v=json.loads(raw)
                check(isinstance(v,dict),502,"provider_response_shape")
                return v
        except ApiError: raise
        except (URLError,HTTPError,TimeoutError,OSError,ValueError,UnicodeError,RecursionError): raise ApiError(502,"provider_unavailable") from None

class Verifier:
    def __init__(self,transport):
        self.transport=transport; self.cache={}; self.last_unknown={}; import threading; self.lock=threading.Lock()
    def key(self,p,kid):
        with self.lock:
            now=time.monotonic()
            cached=self.cache.get(p.name)
            if not cached or cached[0]<=now:
                cached=self._fetch(p,now)
            key=cached[1].get(kid)
            if key is None and now-self.last_unknown.get(p.name,-1e9)>=30:
                self.last_unknown[p.name]=now; cached=self._fetch(p,now); key=cached[1].get(kid)
            check(key is not None,401,"unknown_signing_key")
            return key
    def _fetch(self,p,now):
        doc=self.transport.json(p.jwks_uri)
        keys=doc.get("keys")
        check(isinstance(keys,list) and 0<len(keys)<=20,502,"invalid_jwks")
        result={}
        for k in keys:
            if not isinstance(k,dict) or k.get("kty")!="RSA" or k.get("use","sig")!="sig" or k.get("alg","RS256")!="RS256": continue
            if "key_ops" in k and (not isinstance(k["key_ops"],list) or "verify" not in k["key_ops"]): continue
            kid=k.get("kid")
            check(isinstance(kid,str) and 0<len(kid)<=128 and kid not in result,502,"invalid_jwks")
            try: key=jwt.PyJWK.from_dict(k,algorithm="RS256").key
            except Exception: raise ApiError(502,"invalid_jwks") from None
            check(key.key_size>=2048,502,"invalid_jwks")
            result[kid]=key
        check(bool(result),502,"invalid_jwks")
        self.cache[p.name]=(now+300,result); return self.cache[p.name]
    def claims(self,p,token,nonce,issued,access_token=None,code=None):
        check(isinstance(token,str) and 20<len(token)<=16384,401,"invalid_id_token")
        try: header=jwt.get_unverified_header(token)
        except Exception: raise ApiError(401,"invalid_id_token") from None
        check(header.get("alg")=="RS256" and isinstance(header.get("kid"),str) and 0<len(header["kid"])<=128 and not set(header).intersection({"jku","jwk","x5u","crit"}),401,"invalid_id_token")
        key=self.key(p,header["kid"])
        try:
            c=jwt.decode(token,key,algorithms=["RS256"],audience=p.client_id,issuer=[p.issuer,*p.issuer_aliases],
                         options={"require":["iss","sub","aud","exp","iat","nonce"],"verify_signature":True},
                         leeway=20)
        except Exception: raise ApiError(401,"invalid_id_token") from None
        now=int(time.time())
        check(type(c["iat"]) is int and type(c["exp"]) is int and issued-30<=c["iat"]<=now+20 and c["exp"]>now-20 and c["exp"]<=c["iat"]+86400,401,"invalid_id_token_time")
        check(isinstance(c["sub"],str) and 1<=len(c["sub"])<=255 and same(c["nonce"],nonce),401,"invalid_id_token_nonce_or_subject")
        aud=c["aud"]; azp=c.get("azp")
        check((aud==p.client_id or (isinstance(aud,list) and p.client_id in aud and all(isinstance(v,str) for v in aud))) and (not isinstance(aud,list) or len(aud)==1 or azp==p.client_id) and (azp is None or azp==p.client_id),401,"invalid_authorized_party")
        for claim,value in (("at_hash",access_token),("c_hash",code)):
            if claim in c:
                check(isinstance(value,str) and len(value)<=16384,401,"invalid_token_binding")
                expected=u64(hashlib.sha256(value.encode("ascii")).digest()[:16])
                check(same(c[claim],expected),401,"invalid_token_binding")
        # Identity only; discard email/name/photo, access and refresh tokens.
        return {"iss":p.issuer,"sub":c["sub"]}


FIREBASE_PROJECT="rafeeq-cv"

class FirebaseAdminBoundary:
    """Actual Firebase Admin SDK adapter. Inject auth module/app; no auto-init or live config.
    Use existing project, ADC or protected service account; never send credentials to client.
    """
    def __init__(self,auth_module,app,project=FIREBASE_PROJECT):
        check(project==FIREBASE_PROJECT and getattr(app,"project_id",None)==project,503,"wrong_firebase_project")
        self.auth=auth_module; self.app=app; self.project=project
    def verify(self,token,recent=False):
        check(isinstance(token,str) and 20<len(token)<=16384,401,"firebase_sign_in_required")
        try: c=self.auth.verify_id_token(token,app=self.app,check_revoked=True)
        except Exception: raise ApiError(401,"invalid_or_revoked_firebase_token") from None
        now=int(time.time()); uid=c.get("sub")
        check(c.get("iss")=="https://securetoken.google.com/"+self.project and c.get("aud")==self.project and isinstance(uid,str) and 1<=len(uid)<=128 and c.get("uid",uid)==uid,401,"firebase_identity_mismatch")
        check(type(c.get("auth_time")) is int and 0<c["auth_time"]<=now+20 and type(c.get("exp")) is int and c["exp"]>now and type(c.get("iat")) is int and c["iat"]<=now+20,401,"invalid_firebase_claims")
        if recent: check(now-c["auth_time"]<=REAUTH_AGE,401,"fresh_firebase_reauthentication_required")
        return {"uid":uid,"authTime":c["auth_time"]}
    def active(self,uid):
        # A missing user is never recreated by minting a token for a former UID.
        # Disabled users fail closed. Transport/admin failure is also a hard failure.
        check(isinstance(uid,str) and 1<=len(uid)<=128,401,"invalid_uid")
        try: user=self.auth.get_user(uid,app=self.app)
        except Exception: raise ApiError(401,"firebase_account_not_available") from None
        check(user.uid==uid and not user.disabled,401,"firebase_account_not_available")
        return user
    def create_new_uid(self,uid):
        # Only a durably reserved, newly generated broker UID; do not supply email,
        # arbitrary client's UID, display name, or provider claims.
        check(isinstance(uid,str) and re.fullmatch(r"cvli_[0-9a-f]{32}",uid) is not None,500,"bad_reserved_uid")
        try:user=self.auth.create_user(uid=uid,app=self.app)
        except Exception: raise ApiError(409,"firebase_provisioning_reconciliation_required") from None
        check(user.uid==uid and not user.disabled,409,"firebase_provisioning_reconciliation_required")
        return uid
    def custom_token(self,uid):
        self.active(uid)
        try: t=self.auth.create_custom_token(uid,app=self.app)
        except Exception: raise ApiError(502,"firebase_token_unavailable") from None
        value=t.decode("ascii") if isinstance(t,bytes) else t
        check(isinstance(value,str) and 20<len(value)<=16384,502,"firebase_token_unavailable")
        return value
    def revoke_all(self,token):
        uid=self.verify(token,recent=True)["uid"]
        try:self.auth.revoke_refresh_tokens(uid,app=self.app)
        except Exception: raise ApiError(502,"firebase_revocation_unavailable") from None
        return {"ok":True}
    def disable_for_deletion(self,uid):
        try:
            self.auth.update_user(uid,disabled=True,app=self.app)
            self.auth.revoke_refresh_tokens(uid,app=self.app)
        except Exception: raise ApiError(502,"firebase_disable_unavailable") from None

class BrokerDb:
    """SQLite implementation for single-instance synthetic lab. Production needs durable transactional DB."""
    def __init__(self,path,key):
        check(isinstance(key,bytes) and len(key)==32,503,"broker_key_required")
        self.mac=hmac.new(key,b"CVLineo linked identity hash v1",hashlib.sha256).digest()
        self.aead=AESGCM(hmac.new(key,b"CVLineo auth flow encryption v1",hashlib.sha256).digest())
        self.lock=threading.RLock();self.db=sqlite3.connect(path,isolation_level=None,check_same_thread=False)
        self.db.row_factory=sqlite3.Row
        self.db.executescript("""
        PRAGMA journal_mode=WAL; PRAGMA secure_delete=ON;
        CREATE TABLE IF NOT EXISTS launches(hash TEXT PRIMARY KEY,mode TEXT NOT NULL,uid TEXT,app_challenge TEXT NOT NULL,client TEXT NOT NULL,expiry INT NOT NULL);
        CREATE TABLE IF NOT EXISTS flows(hash TEXT PRIMARY KEY,mode TEXT NOT NULL,uid TEXT,binding_hash TEXT NOT NULL,app_challenge TEXT NOT NULL,client TEXT NOT NULL,secret_box BLOB NOT NULL,issued INT NOT NULL,expiry INT NOT NULL);
        CREATE TABLE IF NOT EXISTS grants(hash TEXT PRIMARY KEY,mode TEXT NOT NULL,uid TEXT,subject_hash TEXT NOT NULL,app_challenge TEXT NOT NULL,client TEXT NOT NULL,expiry INT NOT NULL);
        CREATE TABLE IF NOT EXISTS links(subject_hash TEXT PRIMARY KEY,uid TEXT NOT NULL UNIQUE);
        CREATE TABLE IF NOT EXISTS provisions(subject_hash TEXT PRIMARY KEY,uid TEXT NOT NULL UNIQUE,status TEXT NOT NULL,created INT NOT NULL,updated INT NOT NULL);
        CREATE TABLE IF NOT EXISTS blocked_uids(uid TEXT PRIMARY KEY,blocked_at INT NOT NULL,subject_hash TEXT,delete_not_before INT NOT NULL,status TEXT NOT NULL);
        """)
    @contextmanager
    def tx(self):
        with self.lock:
            self.db.execute("BEGIN IMMEDIATE")
            try: yield; self.db.execute("COMMIT")
            except BaseException: self.db.execute("ROLLBACK"); raise
    def row(self,sql,*args):return self.db.execute(sql,args).fetchone()
    def subject(self,c):
        return hmac.new(self.mac,json.dumps([c["iss"],c["sub"]],ensure_ascii=False,separators=(",",":")).encode(),hashlib.sha256).hexdigest()
    def box(self,value,h):
        n=secrets.token_bytes(12);return n+self.aead.encrypt(n,json.dumps(value,separators=(",",":")).encode(),h.encode())
    def unbox(self,body,h):return json.loads(self.aead.decrypt(body[:12],body[12:],h.encode()))
    def cleanup(self):
        for t in ("launches","flows","grants"):self.db.execute(f"DELETE FROM {t} WHERE expiry<=?",(int(time.time()),))
    def cap(self,t):
        check(t in ("launches","flows","grants"),500,"internal_error")
        check(self.row(f"SELECT count(*) FROM {t}")[0]<MAX_PENDING_GLOBAL,429,"auth_capacity")
    def unblocked(self,uid,subject=None):
        check(not self.row("SELECT uid FROM blocked_uids WHERE uid=? OR subject_hash=? AND subject_hash IS NOT NULL",uid,subject),401,"account_deletion_pending")

class LinkedInBroker:
    """Auth ONLY on top of the existing Firebase UID; no secondary account/session service."""
    def __init__(self,db,firebase,provider,origin,transport=None,custom_token_confirmed=False,allow_new_linkedin_accounts=False):
        self.d=db;self.firebase=firebase;self.p=provider;self.origin=origin.rstrip("/")
        p=secure_url(self.origin);check(p.path in ("","/"),503,"bad_public_origin")
        self.transport=transport or HttpsTransport();self.verifier=Verifier(self.transport)
        self.custom_token_confirmed=custom_token_confirmed;self.allow_registration=allow_new_linkedin_accounts
        if provider is not None:
            provider.validate()
            check(provider.name=="linkedin" and provider.redirect_uri==self.origin+"/v2/auth/callback/linkedin",503,"bad_provider_configuration")
    def enabled(self):
        # Separate gate for existing Firebase rules/deletion integration + reviewed service credentials.
        check(self.p is not None and self.custom_token_confirmed,503,"linkedin_broker_not_enabled")
        return self.p
    def prepare(self,client,app_challenge,mode,firebase_token=None,confirmation=None):
        """Web app generates verifier in sessionStorage; Android in Keystore-protected pending state.
        This method receives only its S256 challenge; web and mobile use same registered backend callback.
        """
        self.enabled();check(client in ("web","android") and mode in ("sign_in","link","register") and token_ok(app_challenge),400,"bad_flow")
        if mode=="register":
            check(self.allow_registration,503,"linkedin_registration_not_enabled")
            check(confirmation=="CREATE_NEW_ACCOUNT",400,"explicit_new_account_confirmation_required")
        elif confirmation is not None:raise ApiError(400,"invalid_confirmation")
        if mode=="link":
            user=self.firebase.verify(firebase_token,recent=True);uid=user["uid"]
            self.firebase.active(uid)
        else:
            check(firebase_token is None,409,"logout_before_switch");uid=None
        with self.d.tx():
            self.d.cleanup();self.d.cap("launches")
            if uid: self.d.unblocked(uid)
            launch=opaque();self.d.db.execute("INSERT INTO launches VALUES(?,?,?,?,?,?)",(sha(launch),mode,uid,app_challenge,client,int(time.time())+LAUNCH_TTL))
        return {"browserUrl":self.origin+"/v2/auth/linkedin/browser?"+urlencode({"launch":launch})}
    def begin_browser(self,launch):
        p=self.enabled();check(token_ok(launch),401,"invalid_launch")
        with self.d.tx():
            self.d.cleanup();self.d.cap("flows");r=self.d.row("SELECT * FROM launches WHERE hash=? AND expiry>?",sha(launch),int(time.time()))
            check(r is not None,401,"invalid_launch")
            self.d.db.execute("DELETE FROM launches WHERE hash=?",(sha(launch),))
            if r["uid"]:self.d.unblocked(r["uid"])
            state=opaque();nonce=opaque();binding=opaque();verifier=secrets.token_urlsafe(64);h=sha(state);issued=int(time.time())
            box=self.d.box({"nonce":nonce,"verifier":verifier},h)
            self.d.db.execute("INSERT INTO flows VALUES(?,?,?,?,?,?,?,?,?)",(h,r["mode"],r["uid"],sha(binding),r["app_challenge"],r["client"],box,issued,issued+FLOW_TTL))
        params={"response_type":"code","client_id":p.client_id,"redirect_uri":p.redirect_uri,"scope":"openid profile email","state":state,"nonce":nonce,"code_challenge":challenge(verifier),"code_challenge_method":"S256"}
        return {"authorizationUrl":p.authorization_endpoint+"?"+urlencode(params),"binding":binding}
    def callback(self,query,binding):
        p=self.enabled()
        check(isinstance(query,dict) and all(isinstance(v,str) for v in query.values()) and token_ok(query.get("state")) and token_ok(binding),401,"invalid_callback")
        if "iss" in query:check(query["iss"]==p.issuer,401,"callback_issuer_mismatch")
        code=query.get("code");err=query.get("error")
        check(bool(code)^bool(err) and (not code or 1<=len(code)<=4096),401,"invalid_callback")
        h=sha(query["state"])
        with self.d.tx():
            row=self.d.row("SELECT * FROM flows WHERE hash=? AND expiry>?",h,int(time.time()))
            check(row is not None and same(row["binding_hash"],sha(binding)),401,"invalid_callback")
            self.d.db.execute("DELETE FROM flows WHERE hash=?",(h,))
            secret=self.d.unbox(row["secret_box"],h)
        if err:raise ApiError(401,"provider_cancelled")
        # Provider network exchange ONLY after consuming correct state and browser binding.
        tokens=self.transport.json(p.token_endpoint,{"grant_type":"authorization_code","code":code,"client_id":p.client_id,"client_secret":p.client_secret,"redirect_uri":p.redirect_uri,"code_verifier":secret["verifier"]})
        claims=self.verifier.claims(p,tokens.get("id_token"),secret["nonce"],row["issued"],tokens.get("access_token"),code)
        subject=self.d.subject(claims)
        # Do not store email, name, raw subject, or any provider token.
        with self.d.tx():
            self.d.cleanup();self.d.cap("grants");self.d.unblocked(row["uid"],subject)
            grant=opaque();self.d.db.execute("INSERT INTO grants VALUES(?,?,?,?,?,?,?)",(sha(grant),row["mode"],row["uid"],subject,row["app_challenge"],row["client"],int(time.time())+GRANT_TTL))
        # Fixed HTTPS app path. Only one-time grant bound to verifier, not Firebase custom token.
        target="/app/auth-complete" if row["client"]=="android" else "/auth-complete"
        return {"redirect":self.origin+target+"?"+urlencode({"grant":grant})}
    def redeem(self,client,grant,app_verifier,firebase_token=None,confirmation=None):
        self.enabled();check(client in ("web","android") and token_ok(grant) and verifier_ok(app_verifier),401,"invalid_grant")
        # Peek only; consume after verifier and mode checks. No Firebase calls under DB lock.
        with self.d.tx():
            row=self.d.row("SELECT * FROM grants WHERE hash=? AND expiry>?",sha(grant),int(time.time()))
            check(row is not None and row["client"]==client and same(row["app_challenge"],challenge(app_verifier)),401,"invalid_grant")
            if row["mode"]=="register":
                check(self.allow_registration,503,"linkedin_registration_not_enabled")
                check(confirmation=="CREATE_NEW_ACCOUNT",400,"explicit_new_account_confirmation_required")
            elif confirmation is not None:raise ApiError(400,"invalid_confirmation")
            self.d.db.execute("DELETE FROM grants WHERE hash=?",(sha(grant),))
        if row["mode"]=="link":
            # Explicit fresh Firebase reauth required again at final link, same verified UID.
            user=self.firebase.verify(firebase_token,recent=True);uid=user["uid"]
            check(uid==row["uid"],403,"link_account_mismatch")
            self.firebase.active(uid)
            with self.d.tx():
                self.d.unblocked(uid,row["subject_hash"])
                pending=self.d.row("SELECT status FROM provisions WHERE subject_hash=?",row["subject_hash"])
                check(not pending or pending["status"]=="complete",409,"firebase_provisioning_reconciliation_required")
                found=self.d.row("SELECT uid FROM links WHERE subject_hash=?",row["subject_hash"])
                check(found is None or found["uid"]==uid,409,"linkedin_identity_already_linked")
                old=self.d.row("SELECT subject_hash FROM links WHERE uid=?",uid)
                check(old is None or old["subject_hash"]==row["subject_hash"],409,"different_linkedin_identity_already_linked")
                self.d.db.execute("INSERT OR IGNORE INTO links VALUES(?,?)",(row["subject_hash"],uid))
            return {"uid":uid,"linked":True}
        check(firebase_token is None,409,"logout_before_switch")
        if row["mode"]=="register":
            return self._register_new(row["subject_hash"])
        with self.d.tx():
            found=self.d.row("SELECT uid FROM links WHERE subject_hash=?",row["subject_hash"])
            check(found is not None,409,"linkedin_not_linked_use_existing_google_account")
            uid=found["uid"];self.d.unblocked(uid,row["subject_hash"])
        # Never mint custom auth for a new/unlinked UID and never search email.
        token=self.firebase.custom_token(uid)
        with self.d.tx():
            # Check deletion marker once again after minting. Deletion coordinator must disable before purge;
            # issued custom tokens can otherwise recreate a deleted UID before expiration.
            self.d.unblocked(uid,row["subject_hash"])
        return {"uid":uid,"firebaseCustomToken":token}
    def _register_new(self,subject):
        # A prior successful registration can only sign in to its existing UID; repeated registration
        # cannot create more accounts. Ambiguous create_user outcomes never adopt a colliding UID.
        check(self.allow_registration,503,"linkedin_registration_not_enabled")
        with self.d.tx():
            self.d.unblocked(None,subject)
            check(not self.d.row("SELECT uid FROM links WHERE subject_hash=?",subject),409,"linkedin_already_registered_sign_in")
            check(not self.d.row("SELECT uid FROM provisions WHERE subject_hash=?",subject),409,"firebase_provisioning_reconciliation_required")
            uid="cvli_"+new_id().replace("-","")
            now=int(time.time())
            self.d.db.execute("INSERT INTO provisions VALUES(?,?,?,?,?)",(subject,uid,"provisioning",now,now))
        # A committed reservation precedes the nontransactional Firebase create_user operation.
        # No guessing after timeouts, collisions, partial effects, or process death.
        try:self.firebase.create_new_uid(uid)
        except BaseException:
            with self.d.tx():
                self.d.db.execute("UPDATE provisions SET status='needs_reconciliation',updated=? WHERE subject_hash=? AND uid=?",(int(time.time()),subject,uid))
            raise
        try:
            with self.d.tx():
                self.d.unblocked(uid,subject)
                row=self.d.row("SELECT * FROM provisions WHERE subject_hash=? AND uid=? AND status='provisioning'",subject,uid)
                check(row is not None,409,"firebase_provisioning_reconciliation_required")
                self.d.db.execute("INSERT INTO links VALUES(?,?)",(subject,uid))
                self.d.db.execute("UPDATE provisions SET status='complete',updated=? WHERE subject_hash=?",(int(time.time()),subject))
        except BaseException:
            with self.d.tx():
                self.d.db.execute("UPDATE provisions SET status='needs_reconciliation',updated=? WHERE subject_hash=? AND uid=? AND status!='complete'",(int(time.time()),subject,uid))
            raise
        # If mint fails after completed registration, subsequent sign-in uses same durable mapping.
        token=self.firebase.custom_token(uid)
        with self.d.tx():self.d.unblocked(uid,subject)
        return {"uid":uid,"firebaseCustomToken":token,"created":True}
    def reconciliation_summary(self):
        # Internal operator-only aggregate view, not a public endpoint. Ambiguous rows
        # require independent provider + Firebase audit verification, never automatic adoption.
        with self.d.tx():
            return {"pending":self.d.row("SELECT count(*) FROM provisions WHERE status!='complete'")[0]}
    def begin_deletion(self,firebase_token,confirmation):
        """Pre-deletion guard for linked accounts; actual data deletion is outside this lane.
        Must precede any Firestore/Auth delete. No user/account deletion triggered by test execution.
        """
        check(confirmation=="DELETE_ACCOUNT",400,"explicit_confirmation_required")
        uid=self.firebase.verify(firebase_token,recent=True)["uid"]
        with self.d.tx():
            now=int(time.time());link=self.d.row("SELECT subject_hash FROM links WHERE uid=?",uid)
            existing=self.d.row("SELECT * FROM blocked_uids WHERE uid=?",uid)
            if not existing:self.d.db.execute("INSERT INTO blocked_uids VALUES(?,?,?,?,?)",(uid,now,link["subject_hash"] if link else None,now+3600+120,"blocking"))
        # Block broker issuance before disabling, so failure is fail-closed. Operator must retry disable on failure.
        self.firebase.disable_for_deletion(uid)
        with self.d.tx():
            row=self.d.row("SELECT * FROM blocked_uids WHERE uid=?",uid)
            # Start countdown only after account disabled. One-hour custom token lifetime + margin.
            not_before=max(row["delete_not_before"],int(time.time())+3720)
            self.d.db.execute("UPDATE blocked_uids SET status='disabled',delete_not_before=? WHERE uid=?",(not_before,uid))
        return {"uid":uid,"status":"firebase_disabled_revoke_and_data_purge_pending","deleteAuthUserNotBefore":not_before}

def callback_query(raw):
    check(isinstance(raw,str) and len(raw)<=8192,400,"invalid_callback")
    try:q=parse_qs(raw,keep_blank_values=True,strict_parsing=True,max_num_fields=16)
    except ValueError:raise ApiError(400,"invalid_callback") from None
    check(all(len(v)==1 for v in q.values()),400,"duplicate_callback_parameter")
    return {k:v[0] for k,v in q.items()}

def binding_cookie(value):
    check(token_ok(value),500,"internal_error")
    return f"__Host-cv_oidc={value}; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age={FLOW_TTL}"
