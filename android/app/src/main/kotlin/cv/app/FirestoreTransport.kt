package cv.app

import com.google.android.gms.tasks.Tasks
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Source
import cv.core.DeletionTransport
import cv.core.AtomicDocumentTransport
import cv.core.GuardedWrite
import cv.core.GuardedCommit
import java.util.concurrent.TimeUnit

/** Blocking IO only, never main thread. No listeners or polling. Server failure throws instead of reading stale cache. */
class FirestoreTransport(private val db: FirebaseFirestore) : AtomicDocumentTransport, DeletionTransport {
    var confirmedReads: Int = 0
        private set
    var confirmedWrites: Int = 0
        private set
    override fun get(path: String): Map<String, Any?>? {
        val doc = Tasks.await(db.document(path).get(Source.SERVER), 20, TimeUnit.SECONDS)
        check(!doc.metadata.isFromCache&&!doc.metadata.hasPendingWrites()) { "server snapshot required" }
        confirmedReads++
        return if (doc.exists()) doc.data else null
    }
    override fun list(path: String): Map<String, Map<String, Any?>> {
        val docs = Tasks.await(db.collection(path).get(Source.SERVER), 20, TimeUnit.SECONDS)
        check(!docs.metadata.isFromCache&&!docs.metadata.hasPendingWrites()) { "server snapshot required" }
        confirmedReads += maxOf(1, docs.size())
        return docs.documents.associate { it.id to requireNotNull(it.data) }
    }
    override fun put(path: String, fields: Map<String, Any?>) {
        Tasks.await(db.document(path).set(fields), 20, TimeUnit.SECONDS)
        confirmedWrites++
    }

    override fun compareAndSet(markerPath:String,writes:List<GuardedWrite>) {
        require(writes.size in 1..100)
        val result=Tasks.await(db.runTransaction { txn ->
            val marker=txn.get(db.document(markerPath))
            val markerData=if(marker.exists())marker.data else null
            val actual=linkedMapOf<String,Map<String,Any?>?>()
            for(w in writes){
                val snap=if(w.path==markerPath)marker else txn.get(db.document(w.path))
                actual[w.path]=if(snap.exists())snap.data else null
            }
            val needed=GuardedCommit.needed(markerData,writes,actual)
            for(w in needed)txn.set(db.document(w.path),w.desired)
            needed.size
        },60,TimeUnit.SECONDS)
        // Counters are confirmed operations, not retries billed by Firestore.
        confirmedReads+=1+writes.count { it.path!=markerPath }
        confirmedWrites+=result
    }

    /** Physical deletion, used only by the account wipe. Everything else deletes by writing a tombstone. */
    override fun delete(path: String) {
        Tasks.await(db.document(path).delete(), 20, TimeUnit.SECONDS)
        confirmedWrites++
    }
}
