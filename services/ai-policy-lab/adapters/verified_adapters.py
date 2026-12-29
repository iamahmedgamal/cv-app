"""Production-boundary reference adapters; NO network or route activation by default.

Transport, verified account, secrets, offer catalog, and atomic grant store are
server-side dependencies. The included SQLite store is a testable reference inbox
and entitlement lot store, NOT a replacement for CVLineo's shipping ledger.
"""
from __future__ import annotations
import base64,binascii,hashlib,hmac,re,secrets,sqlite3,time,uuid,threading
from urllib.parse import quote,urlencode
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime,timezone
from pathlib import Path
from typing import Callable,Protocol
from zoneinfo import ZoneInfo
from cryptography.exceptions import InvalidSignature,InvalidTag
from cryptography.hazmat.primitives import hashes,serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

KEY_URL="https://www.gstatic.com/admob/reward/verifier-keys.json"
TEST_KEY_URL="https://www.gstatic.com/admob/reward/verifier-keys-test.json"
PLAY_ROOT="https://androidpublisher.googleapis.com/androidpublisher/v3"
PLAY_SCOPE="https://www.googleapis.com/auth/androidpublisher"
TEST_REWARDED_ID="ca-app-pub-3940256099942544/5224354917"
class Rejected(Exception):pass
class Unavailable(Exception):pass
def require(cond,msg="Invalid verification data"):
    if not cond:raise Rejected(msg)
def uid(x):
    # Preserve the existing Firebase Auth UID exactly. Canonical UUID is lab-only.
    require(type(x)is str and 1<=len(x)<=128 and all(ord(c)>=32 and ord(c)!=127 for c in x),"Verified Firebase account required")
    return x
def safe_id(s,limit=128):
    return type(s)is str and bool(re.fullmatch(r"[A-Za-z0-9_.-]{1,"+str(limit)+r"}",s))
def num(s,max_digits=20):return type(s)is str and bool(re.fullmatch(r"[0-9]{1,"+str(max_digits)+r"}",s))
def secret_check(k):require(type(k)is bytes and len(k)==32,"Server secret must be 32 bytes")
def opaque(key,namespace,value):return hmac.new(key,(namespace+"\0"+value).encode(),hashlib.sha256).hexdigest()
def day(ts):return datetime.fromtimestamp(ts,ZoneInfo("Africa/Cairo")).strftime("%Y-%m-%d")
def b64url(s):
    require(type(s)is str and bool(re.fullmatch(r"[A-Za-z0-9_-]{1,512}={0,2}",s)),"Malformed signature")
    try:return base64.b64decode(s.rstrip("=")+"="*((-len(s.rstrip("=")))%4),altchars=b"-_",validate=True)
    except (ValueError,binascii.Error):raise Rejected("Malformed signature") from None
@dataclass(frozen=True)
class VerifiedAccount:
    """Only built by middleware verifying Firebase ID token for rafeeq-cv.
    Existing Firebase UID preserved; canonical UUID used only in lab fixture.
    """
    canonical_uid:str
    project:str="rafeeq-cv"
    def __post_init__(self):
        require(self.project=="rafeeq-cv","Wrong Firebase project");uid(self.canonical_uid)

class KeyFetcher(Protocol):
    def __call__(self,exact_https_url:str)->dict:...
class RotatingKeys:
    """Only trusted fixed Google endpoint; injected HTTPS transport, no redirects.
    No live fetching on initialization. Unknown key refresh is rate-limited.
    """
    def __init__(self,fetch:KeyFetcher,*,test=False,clock=time.monotonic,ttl=3600,min_refresh=30):
        require(type(test)is bool and 1<=ttl<=86400 and 0<=min_refresh<=300)
        self.fetch,self.url,self.clock,self.ttl,self.min_refresh=fetch,TEST_KEY_URL if test else KEY_URL,clock,ttl,min_refresh
        self.keys={};self.until=0;self.last=None;self.lock=threading.Lock()
    def get(self,key_id):
        with self.lock:
            now=self.clock()
            if now<self.until and key_id in self.keys:return self.keys[key_id]
            if self.last is not None and now-self.last<self.min_refresh:raise Unavailable("Verification key unavailable; retry later")
            self.last=now
            try:
                body=self.fetch(self.url);items=body["keys"];require(type(items)is list and 1<=len(items)<=32)
                keys={}
                for item in items:
                    k=item["keyId"];require(type(k)is int and 0<k<2**63 and k not in keys)
                    raw=base64.b64decode(item["base64"],validate=True);require(len(raw)<=512)
                    pub=serialization.load_der_public_key(raw)
                    require(isinstance(pub,ec.EllipticCurvePublicKey) and pub.key_size in (256,384,521))
                    keys[k]=pub
            except Exception:raise Unavailable("Verification key refresh unavailable") from None
            self.keys=keys;self.until=now+self.ttl
            if key_id not in keys:raise Unavailable("Verification key unavailable; retry later")
            return keys[key_id]

@dataclass(frozen=True)
class Reward:
    tx:str;nonce:str;binding:str;unit:str;timestamp_ms:int
def verify_ssv(raw_query:str,keys:RotatingKeys)->Reward:
    # This application issues ASCII-only opaque custom/user IDs and configures ASCII
    # reward item. Reject escapes in signed part to keep raw and URI-decoded bytes identical.
    require(type(raw_query)is str and 1<=len(raw_query)<=4096 and raw_query.isascii())
    parts=raw_query.split("&");require(len(parts)==10 and parts[-2].startswith("signature=") and parts[-1].startswith("key_id="),"Malformed callback")
    pairs={}
    for part in parts:
        require(part.count("=")>=1)
        k,v=part.split("=",1);require(k not in pairs and v!="","Duplicate or empty callback field");pairs[k]=v
    require(set(pairs)=={"ad_network","ad_unit","custom_data","reward_amount","reward_item","timestamp","transaction_id","user_id","signature","key_id"})
    require(all("%" not in s and "+" not in s for s in parts[:-2]),"Noncanonical callback encoding")
    require(num(pairs["ad_network"]) and num(pairs["ad_unit"]) and num(pairs["timestamp"],16) and num(pairs["key_id"],19))
    require(pairs["reward_amount"]=="1" and pairs["reward_item"]=="credit","Unexpected reward")
    require(bool(re.fullmatch(r"[0-9a-fA-F]{16,128}",pairs["transaction_id"])) and bool(re.fullmatch(r"[0-9a-f]{32}",pairs["custom_data"])) and bool(re.fullmatch(r"[0-9a-f]{64}",pairs["user_id"])))
    keyid=int(pairs["key_id"]);require(0<keyid<2**63)
    sig=b64url(pairs["signature"]);tbs="&".join(parts[:-2]).encode("ascii")
    try:keys.get(keyid).verify(sig,tbs,ec.ECDSA(hashes.SHA256()))
    except InvalidSignature:raise Rejected("Invalid reward signature") from None
    return Reward(pairs["transaction_id"].lower(),pairs["custom_data"],pairs["user_id"],pairs["ad_unit"],int(pairs["timestamp"]))

@dataclass(frozen=True)
class Offer:
    sku:str;purchase_option:str;credits:int;days:int|None;consumable:bool=True
    def __post_init__(self):
        require(safe_id(self.sku) and safe_id(self.purchase_option), "Invalid server catalog")
        require(type(self.credits)is int and 1<=self.credits<=100 and self.days in (None,30) and type(self.consumable)is bool)
        require(self.days is None or self.consumable,"Time-limited pass must support repurchase")
class PlayTransport(Protocol):
    """Trusted authenticated server transport, OAuth scope PLAY_SCOPE, no token logs."""
    def get_product(self,package:str,token:str)->dict:...
    def consume(self,package:str,sku:str,token:str)->None:...
    def acknowledge(self,package:str,sku:str,token:str)->None:...
    def list_voided(self,package:str,start_ms:int,end_ms:int,page_token:str|None)->dict:...
class AuthorizedRequest(Protocol):
    def __call__(self,method:str,url:str,scope:str,body:dict|None)->dict|None:...
class GooglePlayApi:
    """Exact fixed Google API paths; caller supplies authenticated HTTPS transport.
    Never log request URL, raw token, response body or exception chain. Transport
    must prohibit redirects, cap response/timeout and use server OAuth credentials.
    """
    def __init__(self,request:AuthorizedRequest):self.request=request
    def _call(self,method,path,body=None):
        try:return self.request(method,PLAY_ROOT+path,PLAY_SCOPE,body)
        except Exception:raise Unavailable("Play API request failed") from None
    def get_product(self,package,token):
        r=self._call("GET","/applications/"+quote(package,safe="")+"/purchases/productsv2/tokens/"+quote(token,safe=""))
        if type(r)is not dict:raise Unavailable("Play API invalid response")
        return r
    def consume(self,package,sku,token):
        self._call("POST","/applications/"+quote(package,safe="")+"/purchases/products/"+quote(sku,safe="")+"/tokens/"+quote(token,safe="")+":consume")
    def acknowledge(self,package,sku,token):
        self._call("POST","/applications/"+quote(package,safe="")+"/purchases/products/"+quote(sku,safe="")+"/tokens/"+quote(token,safe="")+":acknowledge",{})
    def list_voided(self,package,start_ms,end_ms,page_token):
        query={"type":"0","includeQuantityBasedPartialRefund":"false","pageSelection.maxResults":"100"}
        if page_token is None:query.update(startTime=str(start_ms),endTime=str(end_ms))
        else:query["pageSelection.token"]=page_token
        r=self._call("GET","/applications/"+quote(package,safe="")+"/purchases/voidedpurchases?"+urlencode(query))
        if type(r)is not dict:raise Unavailable("Voided purchase API invalid response")
        return r
class Store:
    """SQLite reference grant inbox, per-source lot/reversal, encrypted receipt vault.
    Uses transactions for deduplication; production must connect this transaction
    boundary to the existing reservation ledger, not copy balances asynchronously.
    """
    def __init__(self,path,*,key:bytes,clock=time.time):
        secret_check(key);self.path=Path(path);self.key=key;self.clock=clock;self.aead=AESGCM(key)
        with self.tx() as c:
            c.executescript("""CREATE TABLE IF NOT EXISTS reward_intents(nonce TEXT PRIMARY KEY,uid TEXT NOT NULL,binding TEXT NOT NULL,unit TEXT NOT NULL,day TEXT NOT NULL,issued INTEGER NOT NULL,expires INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS rewards(tx TEXT PRIMARY KEY,nonce TEXT UNIQUE NOT NULL,uid TEXT NOT NULL,at INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS receipts(id TEXT PRIMARY KEY,uid TEXT NOT NULL,sku TEXT NOT NULL,opt TEXT NOT NULL,credits INTEGER NOT NULL,days INTEGER,consumable INTEGER NOT NULL,state TEXT NOT NULL,ack TEXT NOT NULL,test INTEGER NOT NULL,vault BLOB NOT NULL,completion INTEGER);
            CREATE TABLE IF NOT EXISTS voided_tombstones(ref TEXT PRIMARY KEY,at INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS ack_jobs(ref TEXT PRIMARY KEY,until INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS grants(source TEXT PRIMARY KEY,uid TEXT NOT NULL,amount INTEGER NOT NULL,remaining INTEGER NOT NULL,expires INTEGER,revoked INTEGER NOT NULL DEFAULT 0);
            CREATE TABLE IF NOT EXISTS audit(seq INTEGER PRIMARY KEY AUTOINCREMENT,kind TEXT NOT NULL,source TEXT NOT NULL,at INTEGER NOT NULL);
            """)
    @contextmanager
    def tx(self):
        c=sqlite3.connect(self.path,timeout=10,isolation_level=None);c.row_factory=sqlite3.Row;c.execute("PRAGMA busy_timeout=10000");c.execute("BEGIN IMMEDIATE")
        try:yield c;c.commit()
        except: c.rollback();raise
        finally:c.close()
    def now(self):return int(self.clock())
    def audit(self,c,kind,source):c.execute("INSERT INTO audit(kind,source,at) VALUES(?,?,?)",(kind,source,self.now()))
    def grant(self,c,source,account,amount,expires=None):
        c.execute("INSERT INTO grants VALUES(?,?,?,?,?,0)",(source,account,amount,amount,expires))
    def revoke(self,c,source):
        r=c.execute("SELECT remaining,amount FROM grants WHERE source=? AND revoked=0",(source,)).fetchone()
        if r:
            c.execute("UPDATE grants SET remaining=0,revoked=1 WHERE source=?",(source,))
            self.audit(c,"revoke_unspent_spent_credit_review",source)
        return r is not None
    def balance(self,account:VerifiedAccount):
        with self.tx() as c:return c.execute("SELECT COALESCE(SUM(remaining),0) FROM grants WHERE uid=? AND revoked=0 AND (expires IS NULL OR expires>?)",(account.canonical_uid,self.now())).fetchone()[0]
    def seal(self,token,ref):
        n=secrets.token_bytes(12);return n+self.aead.encrypt(n,token.encode(),ref.encode())
    def reveal(self,blob,ref):
        try:return self.aead.decrypt(blob[:12],blob[12:],ref.encode()).decode()
        except (InvalidTag,ValueError,UnicodeError):raise Unavailable("Receipt vault unavailable") from None

class RewardsAdapter:
    def __init__(self,store:Store,keys:RotatingKeys,*,binding_key:bytes,allowed_unit:str,enabled=False,cap=3,cooldown=300,can_issue:Callable[[],bool]=lambda:False):
        secret_check(binding_key);require(num(allowed_unit) and type(cap)is int and 0<=cap<=10 and type(cooldown)is int and 0<=cooldown<=3600)
        self.store,self.keys,self.binding_key,self.unit,self.enabled,self.cap,self.cooldown,self.can_issue=store,keys,binding_key,allowed_unit,enabled,cap,cooldown,can_issue
    def issue(self,account:VerifiedAccount,placement="android"):
        require(isinstance(account,VerifiedAccount));require(placement=="android","Web rewards unavailable")
        if not self.enabled or not self.can_issue():raise Unavailable("Rewards unavailable")
        u=account.canonical_uid;now=self.store.now();d=day(now);bind=opaque(self.binding_key,"ssv",u)
        with self.store.tx() as c:
            # Issue only after a real ad has loaded and before show. Conservatively
            # reserve max cap displayed opportunities per Cairo day, not repeated
            # reloads or client-asserted completions; skipped/failed shows use slot.
            n,last=c.execute("SELECT COUNT(*),MAX(issued) FROM reward_intents WHERE uid=? AND day=?",(u,d)).fetchone()
            require(n<self.cap,"Daily reward cap")
            require(last is None or now-last>=self.cooldown,"Reward cooldown")
            nonce=secrets.token_hex(16);expires=now+600
            c.execute("INSERT INTO reward_intents VALUES(?,?,?,?,?,?,?)",(nonce,u,bind,self.unit,d,now,expires))
        return {"custom_data":nonce,"user_id":bind,"expires":expires}
    def accept(self,query):
        # Valid previously issued intent is honored during a provider/config outage.
        if not self.enabled:raise Unavailable("Reward verification disabled")
        r=verify_ssv(query,self.keys);now=self.store.now()
        with self.store.tx() as c:
            existing=c.execute("SELECT * FROM rewards WHERE tx=?",(r.tx,)).fetchone()
            i=c.execute("SELECT * FROM reward_intents WHERE nonce=?",(r.nonce,)).fetchone()
            require(i is not None,"Unknown reward intent")
            require(hmac.compare_digest(i["binding"],r.binding) and i["unit"]==r.unit,"Wrong account or placement")
            if existing:
                require(existing["nonce"]==r.nonce and existing["at"]==r.timestamp_ms//1000,"Reward replay mismatch")
                return {"status":"duplicate","credit":0}
            t=r.timestamp_ms//1000
            require(i["issued"]-5<=t<=i["expires"] and t<=now+30 and now-t<=3*86400,"Reward timestamp outside allowed window")
            require(not c.execute("SELECT 1 FROM rewards WHERE nonce=?",(r.nonce,)).fetchone(),"Intent already completed")
            c.execute("INSERT INTO rewards VALUES(?,?,?,?)",(r.tx,r.nonce,i["uid"],t))
            self.store.grant(c,"ad:"+r.tx,i["uid"],1);self.store.audit(c,"verified_reward","ad:"+r.tx)
            return {"status":"granted","credit":1}

class PlayAdapter:
    def __init__(self,store:Store,transport:PlayTransport,*,package:str,binding_key:bytes,token_key:bytes,catalog:list[Offer],enabled=False,test_only=True,can_issue:Callable[[],bool]=lambda:False):
        secret_check(binding_key);secret_check(token_key);require(safe_id(package) and "." in package)
        require(type(enabled)is bool and type(test_only)is bool)
        self.store,self.transport,self.package,self.binding_key,self.token_key,self.enabled,self.test_only,self.can_issue=store,transport,package,binding_key,token_key,enabled,test_only,can_issue
        self.catalog={(x.sku,x.purchase_option):x for x in catalog};require(len(self.catalog)==len(catalog))
    def account_binding(self,a:VerifiedAccount):
        require(isinstance(a,VerifiedAccount));return opaque(self.binding_key,"play",a.canonical_uid)
    def checkout_allowed(self,account:VerifiedAccount,channel):
        require(isinstance(account,VerifiedAccount))
        # Android Play launch: Play only. Web views use shared entitlement, no gateway.
        return self.enabled and self.can_issue() and channel=="android_play"
    def _token(self,t):
        require(type(t)is str and 1<=len(t)<=4096 and all(32<ord(x)<127 for x in t),"Invalid purchase proof")
        return opaque(self.token_key,"purchase",t)
    def confirm(self,account:VerifiedAccount,token:str):
        require(isinstance(account,VerifiedAccount))
        ref=self._token(token);u=account.canonical_uid
        with self.store.tx() as c:
            old=c.execute("SELECT * FROM receipts WHERE id=?",(ref,)).fetchone()
            if old:require(old["uid"]==u,"Receipt account mismatch")
        # Reconciliation of existing receipt remains active when new purchases off.
        if not self.enabled:raise Unavailable("Purchase verification disabled")
        try:data=self.transport.get_product(self.package,token)
        except Exception:raise Unavailable("Purchase verification unavailable") from None
        return self._verified(account,ref,token,data)
    def _verified(self,a,ref,token,p):
        require(type(p)is dict and hmac.compare_digest(str(p.get("obfuscatedExternalAccountId","")),self.account_binding(a)),"Receipt account mismatch")
        context=p.get("purchaseStateContext");require(type(context)is dict)
        state=context.get("purchaseState");require(state in ("PENDING","PURCHASED","CANCELLED"),"Unknown purchase state")
        test="testPurchaseContext" in p
        require(test==self.test_only,"Wrong payment environment")
        if test:require(p["testPurchaseContext"]=={"fopType":"TEST"},"Unsupported test purchase")
        line=p.get("productLineItem");require(type(line)is list and len(line)==1 and type(line[0])is dict,"Multiple or missing products")
        details=line[0].get("productOfferDetails");require(type(details)is dict)
        sku,opt=line[0].get("productId"),details.get("purchaseOptionId")
        require(type(details.get("quantity"))is int and details["quantity"]==1,"Quantity unsupported")
        refundable=details.get("refundableQuantity");require(type(refundable)is int and refundable in (0,1),"Refund state unavailable")
        consumed=details.get("consumptionState");ack=p.get("acknowledgementState")
        require(consumed in ("CONSUMPTION_STATE_YET_TO_BE_CONSUMED","CONSUMPTION_STATE_CONSUMED") and ack in ("ACKNOWLEDGEMENT_STATE_PENDING","ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED"),"Unknown purchase processing state")
        if state=="PURCHASED":
            try:
                completed=datetime.fromisoformat(p["purchaseCompletionTime"].replace("Z","+00:00"));require(completed.tzinfo is not None)
                completion=int(completed.timestamp());require(0<completion<=self.store.now()+30)
            except (KeyError,ValueError,TypeError,AttributeError,OverflowError):raise Rejected("Invalid completion time") from None
        else:completion=None
        source="play:"+ref;u=a.canonical_uid
        with self.store.tx() as c:
            r=c.execute("SELECT * FROM receipts WHERE id=?",(ref,)).fetchone()
            if c.execute("SELECT 1 FROM voided_tombstones WHERE ref=?",(ref,)).fetchone():
                return {"status":"revoked","granted":False,"ack_pending":False}
            if r:
                require(r["uid"]==u and r["sku"]==sku and r["opt"]==opt and bool(r["test"])==test,"Receipt identity changed")
                offer=Offer(r["sku"],r["opt"],r["credits"],r["days"],bool(r["consumable"]))
            else:
                offer=self.catalog.get((sku,opt));require(offer is not None,"Unknown server offer")
                # Reconcile valid paid tokens even if policy capacity fell after checkout;
                # don't deny an already-paid entitlement for temporary provider outage.
                require(consumed!="CONSUMPTION_STATE_CONSUMED","Unknown previously consumed purchase")
                c.execute("INSERT INTO receipts VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",(ref,u,sku,opt,offer.credits,offer.days,int(offer.consumable),"pending","pending",int(test),self.store.seal(token,ref),completion))
            if r and r["state"]=="revoked":return {"status":"revoked","granted":False,"ack_pending":False}
            if state=="CANCELLED" or (state=="PURCHASED" and refundable==0):
                self.store.revoke(c,source);c.execute("UPDATE receipts SET state='revoked',ack='none' WHERE id=?",(ref,));self.store.audit(c,"verified_revoke",source)
                return {"status":"revoked","granted":False,"ack_pending":False}
            if state=="PENDING":
                # A stale observation cannot demote a previously delivered grant.
                if r and r["state"]=="granted":return {"status":"granted","granted":False,"ack_pending":r["ack"]=="pending"}
                return {"status":"pending","granted":False,"ack_pending":False}
            grantnew=not (r and r["state"]=="granted")
            if grantnew:
                require(consumed!="CONSUMPTION_STATE_CONSUMED","Unknown previously consumed purchase")
                expiry=completion+offer.days*86400 if offer.days else None
                self.store.grant(c,source,u,offer.credits,expiry)
                self.store.audit(c,"verified_purchase",source)
            done=(consumed=="CONSUMPTION_STATE_CONSUMED" if offer.consumable else ack=="ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED")
            if r and r["ack"]=="done":done=True
            c.execute("UPDATE receipts SET state='granted',ack=?,completion=COALESCE(completion,?) WHERE id=?",("done" if done else "pending",completion,ref))
        # Side effects AFTER durable grant; retry same token on transient error.
        if not done:
            with self.store.tx() as c:
                r=c.execute("SELECT state,ack FROM receipts WHERE id=?",(ref,)).fetchone()
                if r["state"]!="granted":return {"status":r["state"],"granted":False,"ack_pending":False}
                if r["ack"]=="done":return {"status":"granted","granted":grantnew,"ack_pending":False}
                c.execute("DELETE FROM ack_jobs WHERE ref=? AND until<=?",(ref,self.store.now()))
                acquired=c.execute("INSERT OR IGNORE INTO ack_jobs VALUES(?,?)",(ref,self.store.now()+120)).rowcount
            if not acquired:return {"status":"granted","granted":grantnew,"ack_pending":True}
            try:
                if offer.consumable:self.transport.consume(self.package,sku,token)
                else:self.transport.acknowledge(self.package,sku,token)
            except Exception:
                with self.store.tx() as c:c.execute("DELETE FROM ack_jobs WHERE ref=?",(ref,))
                return {"status":"granted","granted":grantnew,"ack_pending":True}
            with self.store.tx() as c:
                c.execute("UPDATE receipts SET ack='done' WHERE id=? AND state='granted'",(ref,))
                c.execute("DELETE FROM ack_jobs WHERE ref=?",(ref,))
        return {"status":"granted","granted":grantnew,"ack_pending":False}
    def reconcile(self,receipt_ref:str):
        """Server-only worker for a verified RTDN/voided token or persisted receipt.
        Never expose this method as an unauthenticated client route."""
        require(bool(re.fullmatch(r"[0-9a-f]{64}",receipt_ref)))
        with self.store.tx() as c:
            r=c.execute("SELECT uid,vault FROM receipts WHERE id=?",(receipt_ref,)).fetchone();require(r is not None,"Receipt missing")
            token=self.store.reveal(r["vault"],receipt_ref)
        return self.confirm(VerifiedAccount(r["uid"]),token)
    def reconcile_known_notification(self,*,package,token):
        """Only invoked by authenticated Pub/Sub delivery worker after Google
        JWT/audience/service-account validation. Notification is a hint only;
        current purchase details fetched again. Unknown token waits for verified
        account claim, never assigned by notification payload."""
        require(package==self.package,"Wrong app package")
        ref=self._token(token)
        with self.store.tx() as c:
            r=c.execute("SELECT uid FROM receipts WHERE id=?",(ref,)).fetchone()
        if not r:return {"status":"unclaimed_receipt","granted":False}
        return self.confirm(VerifiedAccount(r["uid"]),token)
    def reconcile_voided_page(self,start_ms:int,end_ms:int,page_token=None):
        """Bounded server-only polling; exact API response authoritative for
        canceled/refunded/chargeback single-item tokens. No raw tokens returned."""
        if not self.enabled:raise Unavailable("Purchase verification disabled")
        now=self.store.now()*1000
        require(type(start_ms)is int and type(end_ms)is int and now-30*86400000<=start_ms<=end_ms<=now)
        require(page_token is None or (type(page_token)is str and 1<=len(page_token)<=2048))
        try:page=self.transport.list_voided(self.package,start_ms,end_ms,page_token)
        except Exception:raise Unavailable("Voided purchases unavailable") from None
        require(type(page)is dict);rows=page.get("voidedPurchases",[]);require(type(rows)is list and len(rows)<=100)
        # Validate entire page before applying; unknown receipts never inferred.
        refs=[]
        for row in rows:
            require(type(row)is dict and ("voidedQuantity" not in row or type(row["voidedQuantity"])is int and row["voidedQuantity"]==1),"Unsupported refund record")
            refs.append(self._token(row.get("purchaseToken")))
        pagination=page.get("tokenPagination",{});require(type(pagination)is dict)
        cursor=pagination.get("nextPageToken");require(cursor is None or (type(cursor)is str and 1<=len(cursor)<=2048))
        revoked=unknown=0
        with self.store.tx() as c:
            for ref in set(refs):
                r=c.execute("SELECT state,test FROM receipts WHERE id=?",(ref,)).fetchone()
                if not r or bool(r["test"])!=self.test_only:
                    c.execute("INSERT OR IGNORE INTO voided_tombstones VALUES(?,?)",(ref,self.store.now()));unknown+=1;continue
                if r["state"]=="revoked":continue
                self.store.revoke(c,"play:"+ref)
                c.execute("UPDATE receipts SET state='revoked',ack='none' WHERE id=?",(ref,))
                self.store.audit(c,"verified_voided_purchase","play:"+ref);revoked+=1
        return {"revoked":revoked,"unknown":unknown,"next_page_token":cursor}
    def shared_entitlement(self,a:VerifiedAccount,channel):
        require(isinstance(a,VerifiedAccount) and channel in ("android_play","web"))
        return {"credits":self.store.balance(a),"checkout":"play_billing" if self.checkout_allowed(a,channel) else "unavailable","external_redirect":False}
