package cv.app

/** Single coalescing queue per authenticated collection lease. Caller holds persistenceLock. */
internal class AutoSyncQueue(private val debounceMs: Long = 1_500, private val minIntervalMs: Long = 30_000) {
    internal data class Authority(val uid: String, val epoch: Long)
    private var authority: Authority? = null
    private var pendingAt: Long? = null
    private var lastStart: Long? = null

    fun request(owner: Authority, now: Long) {
        require(owner.uid.isNotBlank())
        if (owner != authority) {
            lastStart = lastStart.takeIf { authority?.uid == owner.uid }
            authority = owner
            pendingAt = null
        }
        if (pendingAt == null) pendingAt = now
    }
    fun waitMs(owner: Authority, now: Long): Long? {
        if (owner != authority) return null
        val requested = pendingAt ?: return null
        val quietUntil = requested + debounceMs
        val limitUntil = lastStart?.let { it + minIntervalMs } ?: quietUntil
        return (maxOf(quietUntil, limitUntil) - now).coerceAtLeast(0L)
    }
    fun begin(owner: Authority, now: Long): Boolean {
        if (waitMs(owner, now) != 0L) return false
        pendingAt = null
        lastStart = now
        return true
    }
    fun discardPending(owner: Authority) { if (owner == authority) pendingAt = null }
    fun invalidateLease() { pendingAt = null }
}
