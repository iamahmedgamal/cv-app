import copy, os, tempfile, threading, unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from server import Store, MockOIDC, ApiError, serve, new_id, MAX_DOC_BYTES, MAX_PULLS_DAY, MAX_GLOBAL_PULLS_DAY
from client import Device, Http
G="https://mock-google.invalid"; L="https://mock-linkedin.invalid"
def fixture(tag="original"):
    return {"format":"cv-backup","backupVersion":1,"document":{"schemaVersion":1,"profile":{"personal":{"fullName":{"ar":"اسم تجريبي فقط","en":"Synthetic QA Person"},"links":[{"id":"link-1","url":"https://example.invalid/qa"}],"age":29},"experience":[{"id":"xp1","title":{"ar":"مهندس","en":"Engineer"}}]},"cvs":[{"id":"cv-1","name":"Synthetic CV","locale":"ar","templateId":"single","preset":"basic","page":{"kind":"A4"},"style":{},"sections":[{"id":"s1","kind":"personal","visible":True,"order":0}],"fields":{"personal.age":{"visible":False}},"overrides":{"summary":{"ar":"ملخص تجريبي","en":tag}},"updatedAtMillis":1000}]},"versions":[{"id":"v1","note":"preserved synthetic history"}],"syncMetadata":{"profileChangedAt":900,"deletedAt":{"older":800},"unknownFutureField":False}}
class SyncLab(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(); self.dir=Path(self.tmp.name); self.oidc=MockOIDC(os.urandom(32)); self.key=os.urandom(32)
        self.store=Store(str(self.dir/"server.db"),self.key,self.oidc); self.srv=serve(self.store)
        self.thread=threading.Thread(target=self.srv.serve_forever,daemon=True); self.thread.start()
        self.url=f"http://127.0.0.1:{self.srv.server_address[1]}"; self.ka=os.urandom(32); self.kb=os.urandom(32)
        self.a=Device(self.dir/"a.bin",self.ka,Http(self.url)); self.b=Device(self.dir/"b.bin",self.kb,Http(self.url)); self.id=new_id()
    def tearDown(self):
        self.srv.shutdown(); self.srv.server_close(); self.thread.join(); self.store.db.close(); self.tmp.cleanup()
    def sign(self,d,iss=G,sub="qa-a",email="same@example.invalid"):
        return d.sign_in(self.oidc.issue(iss,sub,email))
    def both(self):
        self.assertEqual(self.sign(self.a),self.sign(self.b))
    def write_first(self):
        self.both(); self.a.edit(self.id,fixture()); self.a.flush(); self.b.pull()
    def error(self,status,code,fn):
        with self.assertRaises(ApiError) as cm: fn()
        self.assertEqual((cm.exception.status,cm.exception.code),(status,code))
    def test_mandatory_first_login_and_offline_reopen(self):
        self.error(401,"sign_in_required",lambda:self.a.edit(self.id,fixture()))
        self.error(401,"sign_in_required",lambda:Http(self.url).call("GET","/lab/v2/changes"))
        self.sign(self.a); self.a.online=False; self.a.edit(self.id,fixture())
        copydev=Device(self.dir/"a.bin",self.ka,Http(self.url)); copydev.online=False
        self.assertEqual(copydev.local(self.id)["payload"],fixture())
        self.assertEqual(copydev.uid,self.a.uid)
    def test_bad_mock_proof_wrong_audience_expiry_replay(self):
        self.error(401,"bad_mock_proof",lambda:self.a.sign_in("not-a-token"))
        self.error(401,"bad_mock_claims",lambda:self.a.sign_in(self.oidc.issue(G,"qa-a",aud="other")))
        import time
        self.error(401,"bad_mock_claims",lambda:self.a.sign_in(self.oidc.issue(G,"qa-a",exp=int(time.time())-2)))
        p=self.oidc.issue(G,"qa-a")
        self.a.sign_in(p); self.error(401,"proof_replayed",lambda:self.b.sign_in(p))
    def test_email_does_not_merge_link_requires_current_proof(self):
        a=self.sign(self.a); b=self.sign(self.b,L,"qa-a"); self.assertNotEqual(a,b)
        self.error(409,"identity_already_linked",lambda:self.a.link(self.oidc.issue(L,"qa-a")))
        self.a.link(self.oidc.issue(L,"qa-unclaimed"))
        self.a.logout(); self.assertEqual(self.sign(self.a,L,"qa-unclaimed"),a)
    def test_exact_multilingual_hidden_fields_and_history_roundtrip(self):
        self.write_first()
        self.assertEqual(self.b.local(self.id)["payload"],fixture())
        self.assertEqual(self.b.export()["documents"][0]["payload"],fixture())
        self.assertFalse(self.b.local(self.id)["payload"]["document"]["cvs"][0]["fields"]["personal.age"]["visible"])
    def test_offline_two_clients_conflict_no_silent_overwrite(self):
        self.write_first(); self.a.online=False; self.a.edit(self.id,fixture("A offline"))
        self.b.edit(self.id,fixture("B online")); self.b.flush()
        self.a.online=True; self.a.flush(); self.a.pull()
        self.assertEqual(self.a.local(self.id)["payload"],fixture("A offline"))
        self.assertEqual(self.a.account["remote"][self.id]["payload"],fixture("B online"))
        self.assertEqual(self.a.export()["conflicts"][0]["payload"],fixture("A offline"))
        self.a.resolve(self.id,"keep_local_as_copy"); self.a.flush(); self.b.pull()
        self.assertEqual(self.b.local(self.id)["payload"],fixture("B online"))
        self.assertIn(fixture("A offline"),[x["payload"] for x in self.b.account["docs"].values()])
        self.assertEqual(self.b.export()["conflicts"],[])
    def test_response_loss_duplicate_operation_is_idempotent(self):
        self.both(); self.a.edit(self.id,fixture()); self.a.http.drop_next_push_response=True
        with self.assertRaises(ConnectionError): self.a.flush()
        self.a=Device(self.dir/"a.bin",self.ka,Http(self.url))
        self.a.flush(); self.b.pull()
        self.assertEqual(self.b.local(self.id)["rev"],1)
        self.assertEqual(self.store.count("SELECT count(*) FROM receipts"),1)
    def test_newer_edit_after_unknown_send_survives(self):
        self.both(); self.a.edit(self.id,fixture("old")); self.a.http.drop_next_push_response=True
        with self.assertRaises(ConnectionError): self.a.flush()
        self.a.edit(self.id,fixture("new")); self.a.flush(); self.a.flush(); self.b.pull()
        self.assertEqual(self.b.local(self.id)["payload"],fixture("new"))
        self.assertEqual(self.b.local(self.id)["rev"],2)
    def test_id_replay_with_changed_bytes_rejected(self):
        self.sign(self.a); op={"opId":new_id(),"docId":self.id,"baseRev":0,"operation":"put","payload":fixture()}
        self.a.call("POST","/operations",op); op["payload"]=fixture("mutated")
        self.error(409,"op_id_reused",lambda:self.a.call("POST","/operations",op))
    def test_simultaneous_writers_atomic_one_conflict(self):
        self.write_first()
        self.a.edit(self.id,fixture("A")); self.b.edit(self.id,fixture("B"))
        with ThreadPoolExecutor(2) as ex: list(ex.map(lambda d:d.flush(),[self.a,self.b]))
        self.assertEqual(self.store.count("SELECT count(*) FROM conflicts"),1)
        self.assertEqual(self.store.count("SELECT rev FROM documents"),2)
    def test_user_isolation_same_doc_id(self):
        self.sign(self.a); self.sign(self.b,G,"different")
        self.a.edit(self.id,fixture("A")); self.a.flush(); self.b.pull(); self.assertIsNone(self.b.local(self.id))
        self.b.edit(self.id,fixture("B")); self.b.flush()
        self.assertEqual(self.a.export()["documents"][0]["payload"],fixture("A"))
        self.assertEqual(self.b.export()["documents"][0]["payload"],fixture("B"))
    def test_logout_locks_pending_data_and_relogin_recovers(self):
        uid=self.sign(self.a); self.a.edit(self.id,fixture())
        self.a.online=False; self.a.logout()
        self.error(401,"sign_in_required",lambda:self.a.local(self.id))
        self.a=Device(self.dir/"a.bin",self.ka,Http(self.url))
        self.assertNotEqual(self.sign(self.a,G,"other"),uid)
        self.assertIsNone(self.a.local(self.id)); self.a.logout()
        self.assertEqual(self.sign(self.a),uid); self.assertEqual(self.a.local(self.id)["payload"],fixture())
        self.a.flush(); self.assertEqual(self.a.export()["documents"][0]["rev"],1)
    def test_online_logout_revokes_session(self):
        self.sign(self.a); old=self.a.account["token"]; self.a.logout()
        self.error(401,"sign_in_required",lambda:Http(self.url).call("GET","/lab/v2/changes",old))
    def test_tombstone_no_resurrection_and_explicit_restore(self):
        self.write_first(); self.a.edit(self.id,None,"delete"); self.a.flush()
        self.b.edit(self.id,fixture("stale")); self.b.flush(); self.b.pull()
        self.assertEqual(self.b.local(self.id)["payload"],fixture("stale"))
        self.assertTrue(self.b.account["remote"][self.id]["deleted"])
        self.b.resolve(self.id,"keep_remote")
        self.error(409,"explicit_restore_required",lambda:self.b.edit(self.id,fixture()))
        self.b.edit(self.id,fixture("restored"),"restore"); self.b.flush(); self.a.pull()
        self.assertEqual(self.a.local(self.id)["payload"],fixture("restored")); self.assertEqual(self.a.local(self.id)["rev"],3)
    def test_legacy_recovery_explicit_migration_once(self):
        self.a.import_recovery_fixture("old-doc",fixture())
        self.assertEqual(self.a.recovery_export()["old-doc"],fixture())
        self.error(401,"sign_in_required",lambda:self.a.bind_legacy(["old-doc"],True))
        self.sign(self.a)
        self.error(400,"migration_confirmation_required",lambda:self.a.bind_legacy(["old-doc"]))
        self.a.bind_legacy(["old-doc"],True); self.a.flush()
        self.assertEqual(self.a.recovery_export(),{})
        self.assertEqual(self.a.export()["documents"][0]["payload"],fixture())
        self.error(404,"legacy_missing",lambda:self.a.bind_legacy(["old-doc"],True))
    def test_export_account_deletion_fresh_proof_and_old_session_revoked(self):
        self.write_first(); old=self.b.account["token"]; uid=self.a.uid
        exp=self.a.export(); self.assertEqual(exp["documents"][0]["payload"],fixture())
        self.error(403,"reauth_identity_required",lambda:self.a.delete_account(self.oidc.issue(G,"other"),True))
        self.error(400,"explicit_confirmation_required",lambda:self.a.delete_account(self.oidc.issue(G,"qa-a")))
        self.a.delete_account(self.oidc.issue(G,"qa-a"),True)
        self.error(401,"sign_in_required",lambda:Http(self.url).call("GET","/lab/v2/export",old))
        self.assertEqual(self.store.count("SELECT count(*) FROM documents"),0)
        self.assertEqual(self.store.count("SELECT count(*) FROM audit"),0)
        self.assertNotEqual(self.sign(self.a),uid); self.assertEqual(self.a.export()["documents"],[])
    def test_delete_account_preserves_unsent_local_recovery(self):
        self.sign(self.a); self.a.edit(self.id,fixture())
        self.error(409,"unsynced_local_recovery_required",lambda:self.a.delete_account(self.oidc.issue(G,"qa-a"),True))
        self.assertEqual(self.a.local(self.id)["payload"],fixture())
    def test_pagination_and_budget(self):
        self.both()
        for _ in range(22): self.a.edit(new_id(),fixture()); self.a.flush()
        self.b.pull(); self.assertEqual(len(self.b.account["docs"]),22)
        self.assertEqual(self.b.account["cursor"],22)
        self.assertEqual(self.store.count("SELECT reads FROM quota WHERE uid=?",self.b.uid),2)
        self.store.db.execute("UPDATE quota SET reads=? WHERE uid=?",(MAX_PULLS_DAY,self.b.uid))
        self.error(429,"daily_budget",self.b.pull)
    def test_ciphertext_not_plaintext_metadata_only_audit(self):
        self.write_first(); self.store.db.execute("PRAGMA wal_checkpoint(TRUNCATE)")
        for p in [self.dir/"a.bin",self.dir/"b.bin",self.dir/"server.db"]:
            data=p.read_bytes()
            self.assertNotIn(b"Synthetic QA Person",data); self.assertNotIn(b"same@example.invalid",data)
            self.assertNotIn("اسم تجريبي فقط".encode(),data)
        self.assertEqual(set(self.store.row("SELECT * FROM audit").keys()),{"uid","event","seq","ts"})
    def test_oversized_document_and_invalid_cursor(self):
        self.sign(self.a); op=dict(opId=new_id(),docId=self.id,baseRev=0,operation="put",payload={"large":"x"*(MAX_DOC_BYTES+1)})
        self.error(413,"document_too_large",lambda:self.a.call("POST","/operations",op))
        self.error(409,"future_cursor",lambda:self.a.call("GET","/changes?cursor=99"))
    def test_conflict_resolution_requires_explicit_choice(self):
        self.write_first(); self.a.edit(self.id,fixture("A")); self.b.edit(self.id,fixture("B")); self.b.flush(); self.a.flush()
        self.error(409,"pull_before_resolve",lambda:self.a.resolve(self.id,"keep_remote"))
        self.error(409,"explicit_conflict_resolution_required",lambda:self.a.edit(self.id,fixture("C")))
    def test_multi_device_reconnect_with_unsent_queue(self):
        self.write_first(); self.a.online=False; self.a.edit(self.id,fixture("offline"))
        with self.assertRaises(ConnectionError): self.a.flush()
        self.a.online=True; self.a.flush(); self.b.pull(); self.assertEqual(self.b.local(self.id)["payload"],fixture("offline"))
    def test_remote_delete_locks_other_device_on_reconnect(self):
        self.write_first(); old=self.b.uid; self.a.delete_account(self.oidc.issue(G,"qa-a"),True)
        self.error(401,"sign_in_required",self.b.pull)
        self.assertIsNone(self.b.uid); self.error(401,"sign_in_required",lambda:self.b.local(self.id))
        self.assertNotEqual(self.sign(self.b),old); self.assertIsNone(self.b.local(self.id))
    def test_local_export_remains_available_offline_and_has_pending(self):
        self.sign(self.a); self.a.online=False; self.a.edit(self.id,fixture("offline export"))
        local=self.a.export_local()
        self.assertEqual(local["documents"][0]["payload"],fixture("offline export"))
        self.assertIn(self.id,local["pending"])
        self.a.logout(); self.error(401,"sign_in_required",self.a.export_local)
    def test_global_budget_rolls_back_without_side_effect(self):
        self.sign(self.a); self.a.pull()
        self.store.db.execute("UPDATE global_quota SET reads=?",(MAX_GLOBAL_PULLS_DAY,))
        self.error(429,"global_sync_budget",self.a.pull)
        self.assertEqual(self.store.count("SELECT reads FROM quota"),1)
    def test_conflict_discard_is_idempotent_and_account_scoped(self):
        self.write_first(); self.a.edit(self.id,fixture("A")); self.b.edit(self.id,fixture("B")); self.b.flush(); self.a.flush()
        cid=self.a.account["conflicts"][self.id]["server"]["conflictId"]
        self.b.logout(); self.sign(self.b,G,"different")
        self.assertEqual(self.b.call("POST","/conflicts/discard",{"conflictId":cid}),{"ok":True})
        self.assertEqual(self.store.count("SELECT count(*) FROM conflicts"),1)
        self.a.call("POST","/conflicts/discard",{"conflictId":cid})
        self.a.call("POST","/conflicts/discard",{"conflictId":cid})
        self.assertEqual(self.store.count("SELECT count(*) FROM conflicts"),0)
if __name__=="__main__": unittest.main(verbosity=2)
