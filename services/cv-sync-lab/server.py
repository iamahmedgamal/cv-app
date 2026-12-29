"""CVLineo sync LAB ONLY. Loopback transport, synthetic identity; never deploy."""
import base64, hashlib, hmac, json, os, re, secrets, sqlite3, threading, time, uuid
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit, parse_qs
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

MAX_DOC_BYTES=96*1024
MAX_DOCS=100
MAX_CONFLICTS=25
MAX_WRITES_DAY=100
MAX_PULLS_DAY=40
MAX_GLOBAL_WRITES_DAY=3000
MAX_GLOBAL_PULLS_DAY=3000
MAX_PAGE=20
MAX_RECEIPTS=10000
# Only these synthetic issuer names; no production provider tokens accepted.
ISSUERS={"https://mock-google.invalid","https://mock-linkedin.invalid"}
AUDIENCE="cvlineo-sync-lab"
def enc(v): return json.dumps(v,ensure_ascii=False,sort_keys=True,separators=(",",":"),allow_nan=False).encode()
def dec(v): return json.loads(v)
def u64(v): return base64.urlsafe_b64encode(v).decode().rstrip("=")
def un64(v): return base64.urlsafe_b64decode(v+"="*(-len(v)%4))
def new_id(): return str(uuid.uuid4())
def valid_id(v):
    try: return isinstance(v,str) and str(uuid.UUID(v))==v
    except (TypeError,ValueError,AttributeError): return False
def sha(v): return hashlib.sha256(v.encode()).hexdigest()

class ApiError(Exception):
    def __init__(self, status, code): self.status=status; self.code=code
def check(cond,status,code):
    if not cond: raise ApiError(status,code)
class Cipher:
    def __init__(self,key):
        assert len(key)==32
        self.key=hmac.new(key,b"CVLineo sync lab fingerprint v1",hashlib.sha256).digest()
        self.aes=AESGCM(hmac.new(key,b"CVLineo sync lab AES v1",hashlib.sha256).digest())
    def box(self,data,aad):
        n=secrets.token_bytes(12); return n+self.aes.encrypt(n,enc(data),aad.encode())
    def unbox(self,data,aad):
        return dec(self.aes.decrypt(data[:12],data[12:],aad.encode()))
    def fingerprint(self,payload): return hmac.new(self.key,b"op:"+enc(payload),hashlib.sha256).hexdigest()

class MockOIDC:
    """Server-side signed synthetic identity fixtures, NOT an OIDC implementation."""
    def __init__(self,key): self.key=key
    def issue(self,iss,sub,email=None,**override):
        c=dict(iss=iss,sub=sub,aud=AUDIENCE,iat=int(time.time()),exp=int(time.time())+180,jti=new_id(),email=email)
        c.update(override); body=u64(enc(c)); return body+"."+u64(hmac.new(self.key,body.encode(),hashlib.sha256).digest())
    def verify(self,token):
        try:
            body,sig=token.split(".")
            expected=hmac.new(self.key,body.encode(),hashlib.sha256).digest()
            check(hmac.compare_digest(un64(sig),expected),401,"bad_mock_proof")
            c=dec(un64(body)); now=int(time.time())
            check(c["iss"] in ISSUERS and c["aud"]==AUDIENCE and isinstance(c["sub"],str) and 0<len(c["sub"])<=128 and isinstance(c["iat"],int) and now-180<=c["iat"]<=now+5 and isinstance(c["exp"],int) and now<c["exp"]<=now+180 and valid_id(c["jti"]),401,"bad_mock_claims")
            return c
        except ApiError: raise
        except Exception: raise ApiError(401,"bad_mock_proof")

class Store:
    def __init__(self,path,key,oidc):
        self.cipher=Cipher(key); self.oidc=oidc; self.lock=threading.RLock()
        self.db=sqlite3.connect(path,isolation_level=None,check_same_thread=False)
        self.db.row_factory=sqlite3.Row
        self.db.executescript("""
        PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA secure_delete=ON;
        CREATE TABLE IF NOT EXISTS users(uid TEXT PRIMARY KEY, seq INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS identities(issuer TEXT NOT NULL, subject_hash TEXT NOT NULL,uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,PRIMARY KEY(issuer,subject_hash));
        CREATE TABLE IF NOT EXISTS proofs(jti TEXT PRIMARY KEY,expiry INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,expiry INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS documents(uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,id TEXT NOT NULL,rev INTEGER NOT NULL,seq INTEGER NOT NULL,deleted INTEGER NOT NULL,body BLOB,PRIMARY KEY(uid,id));
        CREATE INDEX IF NOT EXISTS document_sequence ON documents(uid,seq);
        CREATE TABLE IF NOT EXISTS conflicts(uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,cid TEXT NOT NULL,id TEXT NOT NULL,base_rev INTEGER,server_rev INTEGER,operation TEXT,body BLOB,created INTEGER,PRIMARY KEY(uid,cid));
        CREATE TABLE IF NOT EXISTS receipts(uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,op_id TEXT NOT NULL,digest TEXT NOT NULL,response BLOB NOT NULL,PRIMARY KEY(uid,op_id));
        CREATE TABLE IF NOT EXISTS quota(uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,day INTEGER,reads INTEGER DEFAULT 0,writes INTEGER DEFAULT 0,PRIMARY KEY(uid,day));
        CREATE TABLE IF NOT EXISTS global_quota(day INTEGER PRIMARY KEY,reads INTEGER DEFAULT 0,writes INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS audit(uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,event TEXT NOT NULL,seq INTEGER NOT NULL,ts INTEGER NOT NULL);
        """)
    @contextmanager
    def tx(self):
        with self.lock:
            self.db.execute("BEGIN IMMEDIATE")
            try: yield; self.db.execute("COMMIT")
            except BaseException: self.db.execute("ROLLBACK"); raise
    def row(self,sql,*params): return self.db.execute(sql,params).fetchone()
    def count(self,sql,*params): return self.row(sql,*params)[0]
    def audit(self,uid,event,seq=0):
        self.db.execute("INSERT INTO audit VALUES(?,?,?,?)",(uid,event,seq,int(time.time())))
    def identity(self,c):
        # Subject is never stored plaintext; hash is keyed, and separated from emails.
        return c["iss"],self.cipher.fingerprint(["identity",c["iss"],c["sub"]])
    def consume_proof(self,c):
        self.db.execute("DELETE FROM proofs WHERE expiry<=?",(int(time.time()),))
        check(not self.row("SELECT jti FROM proofs WHERE jti=?",c["jti"]),401,"proof_replayed")
        self.db.execute("INSERT INTO proofs VALUES(?,?)",(c["jti"],c["exp"]))
    def login(self,proof):
        c=self.oidc.verify(proof)
        with self.tx():
            self.consume_proof(c)
            ident=self.identity(c); found=self.row("SELECT uid FROM identities WHERE issuer=? AND subject_hash=?",*ident)
            uid=found["uid"] if found else new_id()
            if not found:
                self.db.execute("INSERT INTO users(uid) VALUES(?)",(uid,))
                self.db.execute("INSERT INTO identities VALUES(?,?,?)",(*ident,uid))
            self.db.execute("DELETE FROM sessions WHERE expiry<=?",(int(time.time()),))
            # Session count bounded; oldest revoked explicitly when threshold reached.
            if self.count("SELECT count(*) FROM sessions WHERE uid=?",uid)>=20:
                self.db.execute("DELETE FROM sessions WHERE token_hash=(SELECT token_hash FROM sessions WHERE uid=? ORDER BY expiry,token_hash LIMIT 1)",(uid,))
            token=secrets.token_urlsafe(32)
            self.db.execute("INSERT INTO sessions VALUES(?,?,?)",(sha(token),uid,int(time.time())+30*86400))
            self.audit(uid,"sign_in")
            return {"uid":uid,"sessionToken":token}
    def uid(self,token):
        check(isinstance(token,str) and len(token)==43,401,"sign_in_required")
        r=self.row("SELECT uid FROM sessions WHERE token_hash=? AND expiry>?",sha(token),int(time.time()))
        check(r is not None,401,"sign_in_required")
        return r["uid"]
    def link(self,token,proof):
        c=self.oidc.verify(proof)
        with self.tx():
            uid=self.uid(token); ident=self.identity(c); self.consume_proof(c)
            found=self.row("SELECT uid FROM identities WHERE issuer=? AND subject_hash=?",*ident)
            check(not found or found["uid"]==uid,409,"identity_already_linked")
            check(found or self.count("SELECT count(*) FROM identities WHERE uid=?",uid)<5,429,"identity_limit")
            self.db.execute("INSERT OR IGNORE INTO identities VALUES(?,?,?)",(*ident,uid))
            self.audit(uid,"identity_link"); return {"uid":uid}
    def logout(self,token):
        with self.tx():
            uid=self.uid(token); self.db.execute("DELETE FROM sessions WHERE token_hash=?",(sha(token),)); self.audit(uid,"sign_out")
            return {"ok":True}
    def quota(self,uid,kind):
        day=int(time.time())//86400
        self.db.execute("DELETE FROM quota WHERE uid=? AND day<?",(uid,day-1))
        self.db.execute("INSERT OR IGNORE INTO quota(uid,day) VALUES(?,?)",(uid,day))
        col,maximum=("reads",MAX_PULLS_DAY) if kind=="read" else ("writes",MAX_WRITES_DAY)
        check(self.count(f"SELECT {col} FROM quota WHERE uid=? AND day=?",uid,day)<maximum,429,"daily_budget")
        self.db.execute("DELETE FROM global_quota WHERE day<?",(day-1,))
        self.db.execute("INSERT OR IGNORE INTO global_quota(day) VALUES(?)",(day,))
        global_max=MAX_GLOBAL_PULLS_DAY if kind=="read" else MAX_GLOBAL_WRITES_DAY
        check(self.count(f"SELECT {col} FROM global_quota WHERE day=?",day)<global_max,429,"global_sync_budget")
        self.db.execute(f"UPDATE global_quota SET {col}={col}+1 WHERE day=?",(day,))
        self.db.execute(f"UPDATE quota SET {col}={col}+1 WHERE uid=? AND day=?",(uid,day))
    def doc_out(self,r):
        ret={k:r[k] for k in ("id","rev","seq")}; ret["deleted"]=bool(r["deleted"]); ret["payload"]=None if r["deleted"] else self.cipher.unbox(r["body"],f'{r["uid"]}:{r["id"]}:{r["rev"]}')
        return ret
    def pull(self,token,cursor=0,limit=MAX_PAGE):
        check(type(cursor) is int and cursor>=0 and type(limit) is int and 1<=limit<=MAX_PAGE,400,"bad_cursor_or_limit")
        with self.tx():
            uid=self.uid(token); self.quota(uid,"read"); current=self.count("SELECT seq FROM users WHERE uid=?",uid)
            check(cursor<=current,409,"future_cursor")
            rows=self.db.execute("SELECT * FROM documents WHERE uid=? AND seq>? ORDER BY seq LIMIT ?",(uid,cursor,limit+1)).fetchall()
            return {"changes":[self.doc_out(r) for r in rows[:limit]],"nextCursor":rows[limit-1]["seq"] if len(rows)>limit else current,"hasMore":len(rows)>limit}
    def op_check(self,op):
        check(isinstance(op,dict) and set(op)=={"opId","docId","baseRev","operation","payload"},400,"bad_op")
        check(valid_id(op["opId"]) and valid_id(op["docId"]) and type(op["baseRev"]) is int and 0<=op["baseRev"]<2**31 and op["operation"] in ("put","delete","restore"),400,"bad_op")
        if op["operation"]=="delete": check(op["payload"] is None,400,"delete_payload")
        else:
            check(isinstance(op["payload"],dict),400,"bad_document")
            try: size=len(enc(op["payload"]))
            except (ValueError,TypeError,RecursionError): raise ApiError(400,"bad_document")
            check(size<=MAX_DOC_BYTES,413,"document_too_large")
    def push(self,token,op):
        self.op_check(op)
        with self.tx():
            uid=self.uid(token); opid=op["opId"]; id=op["docId"]; base=op["baseRev"]; action=op["operation"]; payload=op["payload"]
            digest=self.cipher.fingerprint(op)
            old=self.row("SELECT * FROM receipts WHERE uid=? AND op_id=?",uid,opid)
            if old:
                check(hmac.compare_digest(old["digest"],digest),409,"op_id_reused")
                return self.cipher.unbox(old["response"],f"receipt:{uid}:{opid}")
            check(self.count("SELECT count(*) FROM receipts WHERE uid=?",uid)<MAX_RECEIPTS,429,"receipt_limit_export_required")
            self.quota(uid,"write")
            r=self.row("SELECT * FROM documents WHERE uid=? AND id=?",uid,id); rev=r["rev"] if r else 0
            if base!=rev or (r is not None and r["deleted"] and action=="put") or (action=="restore" and (r is None or not r["deleted"])) or (action=="delete" and r is None):
                check(self.count("SELECT count(*) FROM conflicts WHERE uid=?",uid)<MAX_CONFLICTS,429,"conflict_limit_resolve_required")
                cid=new_id()
                body=self.cipher.box(payload,f"conflict:{uid}:{cid}")
                self.db.execute("INSERT INTO conflicts VALUES(?,?,?,?,?,?,?,?)",(uid,cid,id,base,rev,action,body,int(time.time())))
                result={"status":"conflict","conflictId":cid,"docId":id,"serverRev":rev}
                self.audit(uid,"conflict")
            else:
                if not r: check(self.count("SELECT count(*) FROM documents WHERE uid=?",uid)<MAX_DOCS,429,"document_limit")
                seq=self.count("SELECT seq FROM users WHERE uid=?",uid)+1
                self.db.execute("UPDATE users SET seq=? WHERE uid=?",(seq,uid))
                rev+=1; deleted=action=="delete"
                body=None if deleted else self.cipher.box(payload,f"{uid}:{id}:{rev}")
                self.db.execute("INSERT INTO documents VALUES(?,?,?,?,?,?) ON CONFLICT(uid,id) DO UPDATE SET rev=excluded.rev,seq=excluded.seq,deleted=excluded.deleted,body=excluded.body",(uid,id,rev,seq,deleted,body))
                result={"status":"applied","docId":id,"rev":rev,"seq":seq,"deleted":deleted}
                self.audit(uid,action,seq)
            self.db.execute("INSERT INTO receipts VALUES(?,?,?,?)",(uid,opid,digest,self.cipher.box(result,f"receipt:{uid}:{opid}")))
            return result
    def conflicts(self,token):
        with self.tx():
            uid=self.uid(token); self.quota(uid,"read")
            return {"conflicts":[dict(id=r["cid"],docId=r["id"],baseRev=r["base_rev"],serverRev=r["server_rev"],operation=r["operation"],payload=self.cipher.unbox(r["body"],f'conflict:{uid}:{r["cid"]}')) for r in self.db.execute("SELECT * FROM conflicts WHERE uid=? ORDER BY created,cid",(uid,))]}
    def discard_conflict(self,token,cid):
        check(valid_id(cid),400,"bad_conflict_id")
        with self.tx():
            uid=self.uid(token); self.quota(uid,"write")
            if self.db.execute("DELETE FROM conflicts WHERE uid=? AND cid=?",(uid,cid)).rowcount==1:
                self.audit(uid,"conflict_resolved")
            return {"ok":True} # idempotent, missing IDs do not expose another user
    def export(self,token):
        with self.tx():
            uid=self.uid(token); self.quota(uid,"read")
            return {"uid":uid,"identityProviders":[r["issuer"] for r in self.db.execute("SELECT issuer FROM identities WHERE uid=?",(uid,))],"documents":[self.doc_out(r) for r in self.db.execute("SELECT * FROM documents WHERE uid=?",(uid,))],"conflicts":[dict(id=r["cid"],docId=r["id"],baseRev=r["base_rev"],serverRev=r["server_rev"],operation=r["operation"],payload=self.cipher.unbox(r["body"],f'conflict:{uid}:{r["cid"]}')) for r in self.db.execute("SELECT * FROM conflicts WHERE uid=?",(uid,))]}
    def delete_account(self,token,proof,confirmation):
        check(confirmation=="DELETE_ACCOUNT",400,"explicit_confirmation_required")
        c=self.oidc.verify(proof)
        with self.tx():
            uid=self.uid(token); ident=self.identity(c)
            check(self.row("SELECT uid FROM identities WHERE issuer=? AND subject_hash=? AND uid=?",*ident,uid),403,"reauth_identity_required")
            self.consume_proof(c); self.db.execute("DELETE FROM users WHERE uid=?",(uid,))
        return {"ok":True}

def serve(store,port=0):
    class Handler(BaseHTTPRequestHandler):
        server_version="CVLineoSyncLab"
        def log_message(self,*args): pass # no requests/content/credentials logged.
        def run(self):
            try:
                route=urlsplit(self.path); q=parse_qs(route.query)
                p=route.path; method=self.command
                if method=="POST":
                    check(self.headers.get("Content-Type","").partition(";")[0]=="application/json",415,"json_required")
                    try: n=int(self.headers.get("Content-Length","0"))
                    except ValueError: raise ApiError(400,"bad_length")
                    check(0<n<=MAX_DOC_BYTES+8192,413,"request_size")
                    try: body=dec(self.rfile.read(n)); check(isinstance(body,dict),400,"object_required")
                    except (ValueError,UnicodeError,RecursionError): raise ApiError(400,"bad_json")
                else: body={}
                hdr=self.headers.get("Authorization","")
                token=hdr[7:] if hdr.startswith("Bearer ") else None
                if p=="/lab/v2/session" and method=="POST": out=store.login(body.get("mockProof",""))
                elif p=="/lab/v2/link" and method=="POST": out=store.link(token,body.get("mockProof",""))
                elif p=="/lab/v2/logout" and method=="POST": out=store.logout(token)
                elif p=="/lab/v2/changes" and method=="GET":
                    try: cursor=int(q.get("cursor",["0"])[0]); limit=int(q.get("limit",[str(MAX_PAGE)])[0])
                    except ValueError: raise ApiError(400,"bad_cursor")
                    out=store.pull(token,cursor,limit)
                elif p=="/lab/v2/operations" and method=="POST": out=store.push(token,body)
                elif p=="/lab/v2/conflicts" and method=="GET": out=store.conflicts(token)
                elif p=="/lab/v2/conflicts/discard" and method=="POST": out=store.discard_conflict(token,body.get("conflictId"))
                elif p=="/lab/v2/export" and method=="GET": out=store.export(token)
                elif p=="/lab/v2/account/delete" and method=="POST": out=store.delete_account(token,body.get("mockProof",""),body.get("confirmation"))
                else: raise ApiError(404,"not_found")
                self.answer(200,out)
            except ApiError as e: self.answer(e.status,{"error":e.code})
            except Exception: self.answer(500,{"error":"internal_error"})
        def answer(self,status,out):
            data=enc(out); self.send_response(status); self.send_header("Content-Type","application/json; charset=utf-8"); self.send_header("Cache-Control","no-store"); self.send_header("X-Content-Type-Options","nosniff"); self.send_header("Content-Length",str(len(data))); self.end_headers(); self.wfile.write(data)
        do_POST=do_GET=run
    return ThreadingHTTPServer(("127.0.0.1",port),Handler)
if __name__=="__main__":
    import argparse
    p=argparse.ArgumentParser(); p.add_argument("--port",type=int,default=8181); p.add_argument("--db",default=":memory:"); args=p.parse_args()
    key=bytes.fromhex(os.environ["CV_SYNC_LAB_AES_KEY"]); mock_key=bytes.fromhex(os.environ["CV_SYNC_LAB_MOCK_KEY"])
    if len(mock_key)<32: raise SystemExit("mock key must be >=32 bytes")
    s=Store(args.db,key,MockOIDC(mock_key)); print(f"Synthetic lab only, listening at 127.0.0.1:{args.port}",flush=True); serve(s,args.port).serve_forever()
