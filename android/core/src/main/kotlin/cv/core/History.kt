package cv.core

/** Undo/redo over immutable document states. Max [limit] undo steps (addendum v1.0.4: 200). Pure, no Android. */
class UndoStack<T>(initial: T, private val limit: Int = 200) {
    private val past = ArrayDeque<T>()
    private val future = ArrayDeque<T>()
    var current: T = initial
        private set

    /**
     * Identity of the undo entry that is current now. It changes when the entry itself changes - a new step, an undo, a
     * redo - and not when [replaceCurrent] writes inside the entry it is already on. A writer that must land in a
     * particular entry, such as the render block derived off the main thread, captures this and writes only while it is
     * still the same entry: [replaceCurrent] would otherwise write into whatever step came next.
     */
    var epoch: Long = 0L
        private set

    val canUndo get() = past.isNotEmpty()
    val canRedo get() = future.isNotEmpty()
    val undoSteps get() = past.size

    /** Records a new state. Equal states are ignored; a new edit clears redo. */
    fun push(next: T) {
        if (next == current) return
        past.addLast(current)
        while (past.size > limit) past.removeFirst()
        future.clear()
        current = next
        epoch++
    }

    /** Replaces the current state without a new step (typing inside one step). Redo is cleared like push. */
    fun replaceCurrent(next: T) { if (next != current) { future.clear(); current = next } }

    /**
     * Makes [value] the only state in the stack: nothing to undo, nothing to redo. For a document that was replaced by
     * something outside this device's own edits - a sync merge - where the states below are copies of a document the
     * account no longer has, and undoing into one would turn work that arrived from another device into a local edit.
     */
    fun reset(value: T) {
        past.clear()
        future.clear()
        current = value
        epoch++
    }

    fun undo(): T {
        if (past.isEmpty()) return current
        future.addFirst(current)
        current = past.removeLast()
        epoch++
        return current
    }

    fun redo(): T {
        if (future.isEmpty()) return current
        past.addLast(current)
        current = future.removeFirst()
        epoch++
        return current
    }
}

/** A 30-day local trash: deleted items stay recoverable until [TTL_MILLIS]. */
class Trash<T>(private val ttlMillis: Long = TTL_MILLIS) {
    data class Entry<T>(val id: String, val item: T, val deletedAt: Long)
    private val entries = LinkedHashMap<String, Entry<T>>()

    fun delete(id: String, item: T, now: Long) { entries[id] = Entry(id, item, now) }
    /** Undo of a delete, or restore from the trash screen. Returns null when missing or expired. */
    fun restore(id: String, now: Long): T? {
        purge(now)
        return entries.remove(id)?.item
    }
    fun list(now: Long): List<Entry<T>> { purge(now); return entries.values.sortedByDescending { it.deletedAt } }
    fun purge(now: Long) { entries.values.removeAll { now - it.deletedAt >= ttlMillis } }

    companion object { const val TTL_MILLIS = 30L * 24 * 60 * 60 * 1000 }
}


/** Persistence for the trash and named snapshots (app-only files; neither is part of a backup). */
@kotlinx.serialization.Serializable
data class TrashedCv(val id: String, val deletedAt: Long, val cv: CvView)

@kotlinx.serialization.Serializable
data class NamedSnapshot(val id: Long, val cvId: String, val name: String, val savedAtMillis: Long, val cv: CvView)

object HistoryCodec {
    private val trashSer = kotlinx.serialization.builtins.ListSerializer(TrashedCv.serializer())
    private val snapSer = kotlinx.serialization.builtins.ListSerializer(NamedSnapshot.serializer())
    fun encodeTrash(l: List<TrashedCv>) = Codec.json.encodeToString(trashSer, l)
    fun decodeTrash(t: String): List<TrashedCv> = Codec.json.decodeFromString(trashSer, t)
    fun encodeSnapshots(l: List<NamedSnapshot>) = Codec.json.encodeToString(snapSer, l)
    fun decodeSnapshots(t: String): List<NamedSnapshot> = Codec.json.decodeFromString(snapSer, t)
    /** Drops trashed CVs older than 30 days. */
    fun purge(l: List<TrashedCv>, now: Long) = l.filter { now - it.deletedAt < Trash.TTL_MILLIS }
}
