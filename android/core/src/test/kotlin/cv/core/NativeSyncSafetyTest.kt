package cv.core

import kotlin.test.*

class NativeSyncSafetyTest {
    private fun doc()=Edit.emptyDocument("ar","fixture")
    private fun cv(id:String,name:String,at:Long)=doc().cvs.first().copy(id=id,name=name,updatedAtMillis=at)
    private val a=cv("a","one",100)
    private val b=cv("b","two",100)
    private fun state(vararg cvs:CvView)=SyncState(doc().copy(cvs=cvs.toList()),profileChangedAt=100,
        agreedCvDigests=mapOf(a.id to NativeSyncSafety.cvDigest(a),b.id to NativeSyncSafety.cvDigest(b)),
        agreedProfileDigest=NativeSyncSafety.profileDigest(doc().profile))
    @Test fun omittedCvIsNotACloudDeletion() {
        val plan=NativeSyncSafety.plan(state(a).copy(deletedAt=mapOf("b" to 999)),state(a,b))
        assertTrue(plan.actions.none { it is SyncAction.DeleteRemote })
        assertNotNull(plan.merged.cv("b"))
    }
    @Test fun explicitDeleteRequiresAgreedRemoteContent() {
        val plan=NativeSyncSafety.plan(state(a).copy(explicitDeleteIds=setOf("b"),deletedAt=mapOf("b" to 200)),state(a,b))
        assertTrue(plan.actions.contains(SyncAction.DeleteRemote("b")))
        assertNull(plan.merged.cv("b"))
        assertFailsWith<NativeSyncConflict>{
            NativeSyncSafety.plan(state(a).copy(explicitDeleteIds=setOf("b"),deletedAt=mapOf("b" to 200)),
                state(a,b.copy(name="remote edit",updatedAtMillis=101)))
        }
    }
    @Test fun remoteTombstoneNeverResurrectedWithSkewedEditedCopy() {
        val remote=state(a).copy(deletedAt=mapOf("b" to 120))
        val plan=NativeSyncSafety.plan(state(a,b),remote)
        assertNull(plan.merged.cv("b"))
        assertFailsWith<NativeSyncConflict>{NativeSyncSafety.plan(state(a,b.copy(name="offline edit",updatedAtMillis=500)),remote)}
    }
    @Test fun bothChangedCvFailsClosedAndKeepsInputs() {
        val l=state(a.copy(name="local",updatedAtMillis=200));val r=state(a.copy(name="remote",updatedAtMillis=300))
        assertFailsWith<NativeSyncConflict>{NativeSyncSafety.plan(l,r)}
        assertEquals("local",l.cv("a")?.name);assertEquals("remote",r.cv("a")?.name)
    }
    @Test fun directGuardValidatesEveryReadBeforeAnyWriteAndMarker() {
        val w1=GuardedWrite("one",mapOf("json" to "a"),mapOf("json" to "b"))
        val w2=GuardedWrite("two",null,mapOf("json" to "c"))
        assertEquals(listOf(w1,w2),GuardedCommit.needed(null,listOf(w1,w2),mapOf("one" to w1.expected,"two" to null)))
        assertEquals(listOf(w2),GuardedCommit.needed(null,listOf(w1,w2),mapOf("one" to w1.desired,"two" to null)))
        assertFailsWith<NativeSyncConflict>{GuardedCommit.needed(null,listOf(w1,w2),mapOf("one" to w1.expected,"two" to mapOf("json" to "stale")))}
        assertFailsWith<NativeSyncConflict>{GuardedCommit.needed(mapOf("deletedAtMillis" to 1),listOf(w1),mapOf("one" to w1.expected))}
    }
    @Test fun oldMetadataDoesNotAuthorizeRemoteDeleteAndNewJournalRoundTrips() {
        val old=SyncMetaCodec.decode("""{"profileChangedAt":0,"deletedAt":{"b":200},"base":{}}""")
        assertTrue(old.explicitDeleteIds.isEmpty())
        val next=old.copy(explicitDeleteIds=setOf("b"),agreedCvDigests=mapOf("b" to NativeSyncSafety.cvDigest(b)))
        assertEquals(next,SyncMetaCodec.decode(SyncMetaCodec.encode(next)))
    }

    private class GuardedMemory: AtomicDocumentTransport{
        val docs=linkedMapOf<String,Map<String,Any?>>()
        var race=false
        var commits=0
        override fun get(path:String)=docs[path]
        override fun list(path:String)=docs.filterKeys { it.startsWith("$path/")&&'/' !in it.removePrefix("$path/") }.mapKeys { it.key.removePrefix("$path/") }
        override fun put(path:String,fields:Map<String,Any?>){error("unguarded write")}
        override fun compareAndSet(markerPath:String,writes:List<GuardedWrite>){
            if(race){val target=writes.first();docs[target.path]=mapOf("other" to "changed")}
            val needed=GuardedCommit.needed(docs[markerPath],writes,writes.associate { it.path to docs[it.path] })
            for(w in needed)docs[w.path]=w.desired
            commits++
        }
    }
    @Test fun productionLikeStoreRejectsRacingSnapshotWithoutPartialWrites(){
        val memory=GuardedMemory();val store=DocumentRemoteStore("fixture",memory)
        val local=state(a)
        val first=SyncEngine.tick(local,store)
        assertEquals(1,memory.commits)
        assertTrue(first.agreedCvDigests.containsKey("a"))
        val changed=first.copy(document=first.document.copy(cvs=listOf(a.copy(name="new",updatedAtMillis=200))))
        memory.race=true
        assertFailsWith<NativeSyncConflict>{SyncEngine.tick(changed,store)}
        assertEquals(1,memory.commits)
        assertEquals("new",changed.cv("a")?.name)
    }
}
