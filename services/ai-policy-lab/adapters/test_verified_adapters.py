import unittest, tempfile, pathlib, base64, copy, threading
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime,timezone
from cryptography.hazmat.primitives import hashes,serialization
from cryptography.hazmat.primitives.asymmetric import ec
from verified_adapters import *
class MockPlay:
    def __init__(self):self.payload={};self.calls=[];self.fail=False;self.fail_get=False;self.voids={};self.lock=threading.Lock()
    def get_product(self,package,token):
        with self.lock:self.calls.append(("get",package))
        if self.fail_get:raise RuntimeError("mock external includes synthetic token")
        return copy.deepcopy(self.payload)
    def consume(self,package,sku,token):
        with self.lock:self.calls.append(("consume",sku))
        if self.fail:raise RuntimeError("mock network failure")
    def list_voided(self,package,start_ms,end_ms,page_token):
        self.calls.append(("voided",package));return copy.deepcopy(self.voids)
    def acknowledge(self,package,sku,token):
        with self.lock:self.calls.append(("ack",sku))
        if self.fail:raise RuntimeError("mock network failure")
class Test(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.path=pathlib.Path(self.tmp.name)/"fixture.sqlite";self.now=1798300000
        self.store=Store(self.path,key=b"v"*32,clock=lambda:self.now)
        self.a=VerifiedAccount("syntheticFirebaseUidA28chars");self.b=VerifiedAccount("syntheticFirebaseUidB28chars")
        self.k=ec.generate_private_key(ec.SECP256R1());self.k2=ec.generate_private_key(ec.SECP256R1());self.keyid=3901585526;self.fetches=[];self.fail_keys=False
        self.key_set={self.keyid:self.k}
        def fetch(url):
            self.fetches.append(url)
            if self.fail_keys:raise IOError("fixture network")
            return {"keys":[{"keyId":kid,"base64":base64.b64encode(k.public_key().public_bytes(serialization.Encoding.DER,serialization.PublicFormat.SubjectPublicKeyInfo)).decode()} for kid,k in self.key_set.items()]}
        self.keys=RotatingKeys(fetch,test=True,clock=lambda:self.now,ttl=60,min_refresh=5)
        self.reward=RewardsAdapter(self.store,self.keys,binding_key=b"r"*32,allowed_unit="1234567",enabled=True,can_issue=lambda:True,cap=3,cooldown=1)
        self.play=MockPlay()
        self.catalog=[Offer("fixture-pack","pack-option",10,None),Offer("fixture-pass","pass-option",35,30),Offer("fixture-permanent","perm-option",5,None,False)]
        self.adapter=PlayAdapter(self.store,self.play,package="example.fixture.cv",binding_key=b"p"*32,token_key=b"t"*32,catalog=self.catalog,enabled=True,test_only=True,can_issue=lambda:True)
        self.token="synthetic-test-receipt-NOT-REAL-890"
    def tearDown(self):self.tmp.cleanup()
    def payload(self,account=None,sku="fixture-pack",option="pack-option",state="PURCHASED",refundable=1,consumed=False,test=True):
        self.play.payload={"productLineItem":[{"productId":sku,"productOfferDetails":{"purchaseOptionId":option,"quantity":1,"refundableQuantity":refundable,"consumptionState":"CONSUMPTION_STATE_CONSUMED" if consumed else "CONSUMPTION_STATE_YET_TO_BE_CONSUMED"}}],
          "purchaseStateContext":{"purchaseState":state},"obfuscatedExternalAccountId":self.adapter.account_binding(account or self.a),"acknowledgementState":"ACKNOWLEDGEMENT_STATE_PENDING"}
        if test:self.play.payload["testPurchaseContext"]={"fopType":"TEST"}
        if state=="PURCHASED":self.play.payload["purchaseCompletionTime"]=datetime.fromtimestamp(self.now,timezone.utc).isoformat().replace("+00:00","Z")
        return self.play.payload
    def signed(self,i=None,tx="a"*32,over=None,key=None,keyid=None):
        if i is None:i=self.reward.issue(self.a)
        fields={"ad_network":"123456","ad_unit":"1234567","custom_data":i["custom_data"],"reward_amount":"1","reward_item":"credit","timestamp":str(self.now*1000),"transaction_id":tx,"user_id":i["user_id"]}
        fields.update(over or {})
        raw="&".join(f"{k}={v}" for k,v in fields.items())
        signature=(key or self.k).sign(raw.encode(),ec.ECDSA(hashes.SHA256()))
        return raw+"&signature="+base64.urlsafe_b64encode(signature).decode().rstrip("=")+"&key_id="+str(keyid or self.keyid)
    def test_verified_signature_replay_concurrent(self):
        q=self.signed()
        with ThreadPoolExecutor(max_workers=8) as ex:r=list(ex.map(lambda _:self.reward.accept(q),range(20)))
        self.assertEqual(sum(x["credit"] for x in r),1);self.assertEqual(self.store.balance(self.a),1);self.assertEqual(self.store.balance(self.b),0)
        self.assertEqual(self.fetches,[TEST_KEY_URL])
    def test_bad_signature_parameters_duplicate_and_order(self):
        q=self.signed()
        for bad in [q.replace("reward_amount=1","reward_amount=2"),q.replace("ad_unit=1234567","ad_unit=1234568"),q+"&foo=bar",q.replace("reward_item=credit","reward_item=%63redit"),q.replace("ad_network=123456","ad_network=123456&ad_network=123456"),q.replace("signature=","sig=")]:
            with self.assertRaises(Rejected):self.reward.accept(bad)
        self.assertEqual(self.store.balance(self.a),0)
    def test_valid_signature_wrong_account_or_placement_or_nonce(self):
        i=self.reward.issue(self.a)
        for over in [{"user_id":"b"*64},{"ad_unit":"555"},{"custom_data":"c"*32},{"reward_item":"points"}]:
            with self.assertRaises(Rejected):self.reward.accept(self.signed(i,over=over))
        self.assertEqual(self.store.balance(self.a),0)
    def test_intent_reuse_and_timestamp(self):
        i=self.reward.issue(self.a);self.reward.accept(self.signed(i))
        with self.assertRaises(Rejected):self.reward.accept(self.signed(i,tx="b"*32))
        self.now+=2;i=self.reward.issue(self.a)
        with self.assertRaises(Rejected):self.reward.accept(self.signed(i,tx="c"*32,over={"timestamp":str((self.now-100)*1000)}))
        self.now+=601
        with self.assertRaises(Rejected):self.reward.accept(self.signed(i,tx="d"*32))
    def test_cap_and_web_unavailable(self):
        for i in range(3):self.reward.accept(self.signed(tx=f"{i:032x}"));self.now+=2
        with self.assertRaises(Rejected):self.reward.issue(self.a)
        with self.assertRaises(Rejected):self.reward.issue(self.b,"web")
        self.assertEqual(self.store.balance(self.a),3)
    def test_issued_valid_after_policy_pause(self):
        q=self.signed();self.reward.can_issue=lambda:False
        self.assertEqual(self.reward.accept(q)["credit"],1)
        with self.assertRaises(Unavailable):self.reward.issue(self.a)
    def test_rotation_unknown_key_and_stale_keys_fail_closed(self):
        self.reward.accept(self.signed())
        self.now+=6;self.key_set={111:self.k2};q=self.signed(tx="b"*32,key=self.k2,keyid=111)
        self.assertEqual(self.reward.accept(q)["credit"],1);self.assertEqual(len(self.fetches),2)
        self.now+=61;self.fail_keys=True
        with self.assertRaises(Unavailable):self.reward.accept(q)
    def test_disabled_no_external_calls(self):
        r=RewardsAdapter(self.store,self.keys,binding_key=b"r"*32,allowed_unit="1234567")
        with self.assertRaises(Unavailable):r.issue(self.a)
        with self.assertRaises(Unavailable):r.accept("synthetic")
        self.assertFalse(self.fetches)
        p=PlayAdapter(self.store,self.play,package="example.fixture.cv",binding_key=b"p"*32,token_key=b"t"*32,catalog=self.catalog)
        with self.assertRaises(Unavailable):p.confirm(self.a,self.token)
        self.assertFalse(self.play.calls)
    def test_google_exact_paths(self):
        calls=[]
        def request(method,url,scope,body):calls.append((method,url,scope,body));return {} if method=="GET" else None
        api=GooglePlayApi(request);api.get_product("example.fixture.cv","a/b?c");api.consume("example.fixture.cv","sku","a/b?c");api.acknowledge("example.fixture.cv","sku","a/b?c")
        self.assertEqual(calls[0],("GET",PLAY_ROOT+"/applications/example.fixture.cv/purchases/productsv2/tokens/a%2Fb%3Fc",PLAY_SCOPE,None))
        self.assertEqual(calls[1][1],PLAY_ROOT+"/applications/example.fixture.cv/purchases/products/sku/tokens/a%2Fb%3Fc:consume")
        self.assertEqual(calls[2][1],PLAY_ROOT+"/applications/example.fixture.cv/purchases/products/sku/tokens/a%2Fb%3Fc:acknowledge")
    def test_play_pending_no_grant_then_verified_consume(self):
        self.payload(state="PENDING",refundable=0);self.assertEqual(self.adapter.confirm(self.a,self.token)["status"],"pending");self.assertEqual(self.store.balance(self.a),0);self.assertNotIn(("consume","fixture-pack"),self.play.calls)
        self.payload();r=self.adapter.confirm(self.a,self.token);self.assertTrue(r["granted"]);self.assertFalse(r["ack_pending"]);self.assertEqual(self.store.balance(self.a),10)
        self.assertFalse(self.adapter.confirm(self.a,self.token)["granted"]);self.assertEqual(self.play.calls.count(("consume","fixture-pack")),1)
        self.assertNotIn(self.token.encode(),self.path.read_bytes())
    def test_wrong_account_unknown_offer_and_consumed_unseen(self):
        self.payload(account=self.b)
        with self.assertRaises(Rejected):self.adapter.confirm(self.a,self.token)
        self.payload(option="unknown")
        with self.assertRaises(Rejected):self.adapter.confirm(self.a,self.token)
        self.payload(consumed=True)
        with self.assertRaises(Rejected):self.adapter.confirm(self.a,self.token)
        self.payload(test=False)
        with self.assertRaises(Rejected):self.adapter.confirm(self.a,self.token)
        self.assertEqual(self.store.balance(self.a),0);self.assertEqual(self.store.balance(self.b),0)
    def test_multi_quantity_rejected(self):
        p=self.payload();p["productLineItem"][0]["productOfferDetails"]["quantity"]=2
        with self.assertRaises(Rejected):self.adapter.confirm(self.a,self.token)
    def test_ack_retry_vault_reconcile(self):
        self.payload();self.play.fail=True;r=self.adapter.confirm(self.a,self.token)
        self.assertTrue(r["ack_pending"]);self.assertEqual(self.store.balance(self.a),10)
        # Simulate next server worker after transient network error.
        self.play.fail=False;ref=self.adapter._token(self.token);r=self.adapter.reconcile(ref)
        self.assertFalse(r["granted"]);self.assertFalse(r["ack_pending"]);self.assertEqual(self.store.balance(self.a),10)
        self.assertEqual(self.play.calls.count(("consume","fixture-pack")),2)
    def test_revoke_refund_preserve_other_credit_and_no_resurrection(self):
        self.payload();self.adapter.confirm(self.a,self.token)
        self.payload(sku="fixture-pass",option="pass-option");self.adapter.confirm(self.a,"other-fixture-token");self.assertEqual(self.store.balance(self.a),45)
        self.payload(refundable=0);self.assertEqual(self.adapter.reconcile(self.adapter._token(self.token))["status"],"revoked");self.assertEqual(self.store.balance(self.a),35)
        self.payload();self.assertEqual(self.adapter.confirm(self.a,self.token)["status"],"revoked");self.assertEqual(self.store.balance(self.a),35)
    def test_nonconsumable_ack_and_pass_expiry(self):
        self.payload(sku="fixture-permanent",option="perm-option");self.adapter.confirm(self.a,self.token);self.assertIn(("ack","fixture-permanent"),self.play.calls)
        self.payload(sku="fixture-pass",option="pass-option");self.adapter.confirm(self.a,"pass-fixture-token");self.now+=31*86400
        self.assertEqual(self.store.balance(self.a),5)
    def test_concurrent_purchase_and_single_consume(self):
        self.payload()
        with ThreadPoolExecutor(max_workers=10) as e:r=list(e.map(lambda _:self.adapter.confirm(self.a,self.token),range(20)))
        self.assertEqual(sum(x["granted"] for x in r),1);self.assertEqual(self.store.balance(self.a),10);self.assertEqual(self.play.calls.count(("consume","fixture-pack")),1)
    def test_existing_uid_web_shared_no_gateway(self):
        self.payload();self.adapter.confirm(self.a,self.token)
        self.assertEqual(self.adapter.shared_entitlement(self.a,"web"),{"credits":10,"checkout":"unavailable","external_redirect":False})
        self.assertEqual(self.adapter.shared_entitlement(self.a,"android_play")["checkout"],"play_billing")
        self.assertEqual(self.adapter.shared_entitlement(self.b,"web")["credits"],0)
        with self.assertRaises(Rejected):VerifiedAccount("same-uid","other-project")
    def test_voided_page_known_only_replay_and_bounds(self):
        self.payload();self.adapter.confirm(self.a,self.token)
        self.play.voids={"voidedPurchases":[{"purchaseToken":self.token,"voidedQuantity":1},{"purchaseToken":"unknown-fixture"}],"tokenPagination":{"nextPageToken":"fixture-next"}}
        r=self.adapter.reconcile_voided_page((self.now-60)*1000,self.now*1000)
        self.assertEqual(r,{"revoked":1,"unknown":1,"next_page_token":"fixture-next"})
        self.assertEqual(self.store.balance(self.a),0);self.assertEqual(self.adapter.reconcile_voided_page((self.now-60)*1000,self.now*1000)["revoked"],0)
        self.payload();self.assertEqual(self.adapter.confirm(self.a,"unknown-fixture")["status"],"revoked");self.assertEqual(self.store.balance(self.a),0)
        with self.assertRaises(Rejected):self.adapter.reconcile_voided_page(1,self.now*1000)
    def test_notification_only_hint_and_known_token(self):
        self.payload();self.adapter.confirm(self.a,self.token)
        self.assertEqual(self.adapter.reconcile_known_notification(package="example.fixture.cv",token="unknown-fixture")["status"],"unclaimed_receipt")
        self.payload(state="CANCELLED",refundable=0)
        self.assertEqual(self.adapter.reconcile_known_notification(package="example.fixture.cv",token=self.token)["status"],"revoked")
        self.assertEqual(self.store.balance(self.a),0)
        with self.assertRaises(Rejected):self.adapter.reconcile_known_notification(package="other.app",token=self.token)
    def test_transport_failure_sanitized_no_token(self):
        self.play.fail_get=True
        with self.assertRaises(Unavailable) as x:self.adapter.confirm(self.a,self.token)
        self.assertNotIn(self.token,str(x.exception));self.assertEqual(self.store.balance(self.a),0)
if __name__=="__main__":unittest.main(verbosity=2)
