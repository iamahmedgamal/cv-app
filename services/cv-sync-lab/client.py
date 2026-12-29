"""Reference offline client for Android/web adapter design. Synthetic local test only."""
import copy, json, os, tempfile, urllib.error, urllib.request
from pathlib import Path
from server import ApiError, Cipher, check, new_id
class Http:
    def __init__(self,url): self.url=url; self.drop_next_push_response=False
    def call(self,method,path,token=None,body=None):
        headers={"Content-Type":"application/json"}
        if token: headers["Authorization"]="Bearer "+token
        data=json.dumps(body,ensure_ascii=False).encode() if body is not None else None
        req=urllib.request.Request(self.url+path,data=data,headers=headers,method=method)
        try:
            with urllib.request.urlopen(req,timeout=5) as res: result=json.loads(res.read())
        except urllib.error.HTTPError as e: raise ApiError(e.code,json.loads(e.read())["error"])
        if self.drop_next_push_response and method=="POST" and path.endswith("/operations"):
            self.drop_next_push_response=False
            raise ConnectionError("synthetic network loss AFTER server commit")
        return result
class Device:
    def __init__(self,path,key,http):
        self.path=Path(path); self.cipher=Cipher(key); self.http=http; self.online=True
        self.state=self.cipher.unbox(self.path.read_bytes(),"device-state") if self.path.exists() else {"current":None,"accounts":{},"legacy":{}}
    def save(self):
        self.path.parent.mkdir(parents=True,exist_ok=True)
        fd,tmp=tempfile.mkstemp(dir=self.path.parent)
        try:
            with os.fdopen(fd,"wb") as f:
                f.write(self.cipher.box(self.state,"device-state")); f.flush(); os.fsync(f.fileno())
            os.replace(tmp,self.path)
            dfd=os.open(self.path.parent,os.O_RDONLY)
            try: os.fsync(dfd)
            finally: os.close(dfd)
        finally:
            if os.path.exists(tmp): os.unlink(tmp)
    @property
    def account(self):
        uid=self.state["current"]; check(uid is not None,401,"sign_in_required")
        return self.state["accounts"][uid]
    @property
    def uid(self): return self.state["current"]
    def call(self,method,route,body=None,auth=True):
        if not self.online: raise ConnectionError("offline")
        try: return self.http.call(method,"/lab/v2"+route,self.account["token"] if auth else None,body)
        except ApiError as e:
            # Session expired or account remotely revoked. Lock the local cache;
            # never auto-transfer it to a newly created user id.
            if auth and e.status==401 and e.code=="sign_in_required":
                self.account["token"]=None; self.state["current"]=None; self.save()
            raise
    def sign_in(self,proof):
        check(self.uid is None,409,"logout_before_account_switch")
        v=self.call("POST","/session",{"mockProof":proof},auth=False)
        uid=v["uid"]; a=self.state["accounts"].setdefault(uid,{"token":None,"docs":{},"outbox":{},"conflicts":{},"staged":{},"remote":{},"cursor":0})
        a["token"]=v["sessionToken"]; self.state["current"]=uid; self.save(); return uid
    def link(self,proof): return self.call("POST","/link",{"mockProof":proof})
    def import_recovery_fixture(self,legacy_id,payload):
        # Existing old-app local data; new unsigned session may only recover/export it.
        check(legacy_id not in self.state["legacy"],409,"legacy_exists")
        self.state["legacy"][legacy_id]=copy.deepcopy(payload); self.save()
    def recovery_export(self): return copy.deepcopy(self.state["legacy"])
    def bind_legacy(self,ids,confirmed=False):
        a=self.account; check(confirmed,400,"migration_confirmation_required")
        for id in ids:
            check(id in self.state["legacy"],404,"legacy_missing")
        for id in ids:
            # Don't overwrite existing cloud or device document. Legacy collision
            # creates its own recoverable copy (new identifier) explicitly.
            new=new_id(); payload=copy.deepcopy(self.state["legacy"][id])
            a["outbox"][new]={"submitted":False,"op":{"opId":new_id(),"docId":new,"baseRev":0,"operation":"put","payload":payload}}
            a["docs"][new]={"id":new,"rev":0,"seq":0,"deleted":False,"payload":payload}
            del self.state["legacy"][id]
        self.save()
    def local(self,id): return copy.deepcopy(self.account["docs"].get(id))
    def edit(self,id,payload,operation="put"):
        a=self.account; doc=a["docs"].get(id)
        if doc and doc.get("deleted") and operation=="put":
            raise ApiError(409,"explicit_restore_required")
        check(operation in ("put","delete","restore"),400,"bad_operation")
        if id in a["conflicts"]: raise ApiError(409,"explicit_conflict_resolution_required")
        if operation=="delete": payload=None
        if id in a["outbox"]:
            in_flight=a["outbox"][id]
            if in_flight["submitted"]:
                # Preserve a newer local edit separately until unknown result resolves.
                a["staged"][id]={"operation":operation,"payload":copy.deepcopy(payload)}
            else:
                in_flight["op"]["operation"]=operation; in_flight["op"]["payload"]=copy.deepcopy(payload)
        else:
            a["outbox"][id]={"submitted":False,"op":dict(opId=new_id(),docId=id,baseRev=doc["rev"] if doc else 0,operation=operation,payload=copy.deepcopy(payload))}
        a["docs"][id]={"id":id,"rev":doc["rev"] if doc else 0,"seq":doc["seq"] if doc else 0,"deleted":operation=="delete","payload":copy.deepcopy(payload)}
        self.save()
    def flush(self):
        a=self.account
        for id in list(a["outbox"]):
            entry=a["outbox"][id]; entry["submitted"]=True; self.save()
            op=entry["op"]
            result=self.call("POST","/operations",op)
            if result["status"]=="conflict":
                # Preserve submitted and staged payloads; prior local edits remain visible.
                a["conflicts"][id]={"submitted":copy.deepcopy(op),"server":result,"newer":a["staged"].pop(id,None)}
                del a["outbox"][id]
            else:
                a["docs"][id]=dict(id=id,rev=result["rev"],seq=result["seq"],deleted=result["deleted"],payload=copy.deepcopy(op["payload"]))
                del a["outbox"][id]
                if id in a["staged"]:
                    newer=a["staged"].pop(id)
                    self.edit(id,newer["payload"],newer["operation"])
            self.save()
    def pull(self):
        a=self.account
        while True:
            x=self.call("GET",f'/changes?cursor={a["cursor"]}&limit=20')
            for d in x["changes"]:
                id=d["id"]
                if id in a["outbox"] or id in a["conflicts"]:
                    a["remote"][id]=d
                else:
                    prior=a["docs"].get(id)
                    if not prior or d["rev"]>=prior["rev"]: a["docs"][id]=d
            a["cursor"]=x["nextCursor"]; self.save()
            if not x["hasMore"]: break
    def resolve(self,id,mode):
        a=self.account; c=a["conflicts"][id]; remote=a["remote"].get(id)
        check(remote is not None,409,"pull_before_resolve")
        check(mode in ("keep_remote","keep_local_as_copy"),400,"resolution_required")
        if mode=="keep_local_as_copy":
            local=a["docs"][id]
            check(not local["deleted"],400,"cannot_copy_deleted")
            if not c.get("copyId"):
                c["copyId"]=new_id()
                self.edit(c["copyId"],local["payload"])
        # Explicitly confirm local/server changes no longer need separate conflict record.
        self.call("POST","/conflicts/discard",{"conflictId":c["server"]["conflictId"]})
        a["docs"][id]=remote; del a["conflicts"][id]; a["remote"].pop(id,None); self.save()
    def logout(self):
        # Preserve data/outbox, lock all old account documents from local UI.
        a=self.account
        if self.online:
            try: self.call("POST","/logout",{})
            except (ConnectionError,OSError): pass
            except ApiError as e:
                if e.status!=401: raise
        # Offline logout locks cache and erases client token. Production revocation
        # requires online re-auth or server-side account device management.
        a["token"]=None; self.state["current"]=None; self.save()
    def export_local(self):
        # Separate local recovery export is free/offline, even when sync is capped.
        # Caller chooses a destination and protects the sensitive exported file.
        a=self.account
        return {"uid":self.uid,"documents":copy.deepcopy(list(a["docs"].values())),"pending":copy.deepcopy(a["outbox"]),"staged":copy.deepcopy(a["staged"]),"conflicts":copy.deepcopy(a["conflicts"])}
    def export(self): return self.call("GET","/export")
    def delete_account(self,proof,confirmed=False):
        check(confirmed,400,"explicit_confirmation_required")
        check(not self.account["outbox"] and not self.account["conflicts"],409,"unsynced_local_recovery_required")
        uid=self.uid; self.call("POST","/account/delete",{"mockProof":proof,"confirmation":"DELETE_ACCOUNT"})
        del self.state["accounts"][uid]; self.state["current"]=None; self.save()
