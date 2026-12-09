package cv.app

import com.google.android.gms.tasks.Tasks
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Source
import cv.core.DeletionTransport
import cv.core.DocumentTransport
import java.util.concurrent.TimeUnit

/** Blocking IO only, never main thread. No listeners or polling. Server failure throws instead of reading stale cache. */
class FirestoreTransport(private val db: FirebaseFirestore) : DocumentTransport, DeletionTransport {
    var confirmedReads: Int = 0
        private set
    var confirmedWrites: Int = 0
        private set
    override fun get(path: String): Map<String, Any?>? {
        val doc = Tasks.await(db.document(path).get(Source.SERVER), 20, TimeUnit.SECONDS)
        confirmedReads++
        return if (doc.exists()) doc.data else null
    }
    override fun list(path: String): Map<String, Map<String, Any?>> {
        val docs = Tasks.await(db.collection(path).get(Source.SERVER), 20, TimeUnit.SECONDS)
        confirmedReads += maxOf(1, docs.size())
        return docs.documents.associate { it.id to requireNotNull(it.data) }
    }
    override fun put(path: String, fields: Map<String, Any?>) {
        Tasks.await(db.document(path).set(fields), 20, TimeUnit.SECONDS)
        confirmedWrites++
    }

    /** Physical deletion, used only by the account wipe. Everything else deletes by writing a tombstone. */
    override fun delete(path: String) {
        Tasks.await(db.document(path).delete(), 20, TimeUnit.SECONDS)
        confirmedWrites++
    }
}
