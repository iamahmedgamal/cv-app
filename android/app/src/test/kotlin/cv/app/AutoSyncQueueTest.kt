package cv.app

import org.junit.Test
import org.junit.Assert.*

class AutoSyncQueueTest {
    private val a = AutoSyncQueue.Authority("A", 1)
    private val b = AutoSyncQueue.Authority("B", 2)
    @Test fun manySavesCoalesceAndNeverPoll() {
        val q = AutoSyncQueue()
        assertNull(q.waitMs(a, 0))
        q.request(a, 0); q.request(a, 100); q.request(a, 700)
        assertEquals(1_500L, q.waitMs(a, 0))
        assertFalse(q.begin(a, 1_499))
        assertTrue(q.begin(a, 1_500))
        assertNull(q.waitMs(a, 20_000))
        assertFalse(q.begin(a, 31_500))
    }
    @Test fun requestsDuringInflightHaveOneBoundedNextTick() {
        val q = AutoSyncQueue()
        q.request(a, 0); assertTrue(q.begin(a, 1_500))
        q.request(a, 1_600); q.request(a, 2_000)
        assertEquals(29_500L, q.waitMs(a, 2_000))
        assertFalse(q.begin(a, 31_499))
        assertTrue(q.begin(a, 31_500))
        assertNull(q.waitMs(a, 31_500))
    }
    @Test fun oldUidAndEpochCannotRunAfterSwitch() {
        val q = AutoSyncQueue()
        q.request(a, 0); q.invalidateLease(); q.request(b, 500)
        assertNull(q.waitMs(a, 20_000))
        assertFalse(q.begin(a, 20_000))
        assertTrue(q.begin(b, 2_000))
        assertNull(q.waitMs(b, 2_000))
    }
    @Test fun sameAccountReopenDoesNotResetRateBudget() {
        val q = AutoSyncQueue()
        q.request(a, 0); assertTrue(q.begin(a, 1_500))
        q.invalidateLease()
        val reopened = AutoSyncQueue.Authority("A", 2)
        q.request(reopened, 2_000)
        assertNull(q.waitMs(a, 20_000))
        assertEquals(29_500L, q.waitMs(reopened, 2_000))
        assertTrue(q.begin(reopened, 31_500))
    }
    @Test fun conflictDiscardsAutomaticPendingRequestButExplicitRequestCanRetry() {
        val q = AutoSyncQueue()
        q.request(a, 0); assertTrue(q.begin(a, 1_500))
        q.request(a, 2_000); q.discardPending(a)
        assertNull(q.waitMs(a, 999_000))
        q.request(a, 40_000)
        assertTrue(q.begin(a, 41_500))
    }
}
