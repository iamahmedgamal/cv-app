package cv.core

import kotlin.test.*

/**
 * The merge model behind cross-device sync. Provider-agnostic on purpose: this file knows nothing about Firebase,
 * an account, or a network. It answers one question - given the state on this device and the state in the remote
 * store, what is the merged state and what has to be written on each side.
 */
class SyncTest {

    private fun emptyDoc() = CvDocument(1, Edit.emptyDocument("ar", "x").profile, emptyList())
    private fun doc(vararg cvs: CvView) = CvDocument(1, Edit.emptyDocument("ar", "x").profile, cvs.toList())
    private fun cv(id: String, name: String, at: Long? = null) = Edit.emptyDocument("ar", name).cvs[0].copy(id = id, updatedAtMillis = at)
    private fun ver(id: Long, cvId: String, at: Long) = CvVersion(id, cvId, at, cv(cvId, "v$id"))

    /** A reinstall: this device holds nothing, the account holds everything. Everything comes down, nothing goes up. */
    @Test fun reinstallPullsEverythingBack() {
        val remote = SyncState(
            document = doc(cv("a", "A", 10), cv("b", "B", 20)),
            versions = listOf(ver(1, "a", 10), ver(2, "b", 20)),
            profileChangedAt = 50,
        )
        val plan = Sync.merge(SyncState(emptyDoc()), remote)

        assertEquals(setOf("a", "b"), plan.merged.document.cvs.map { it.id }.toSet())
        assertEquals(0, plan.pushes, "a fresh device has nothing to push, got ${plan.actions}")
        assertTrue(plan.actions.contains(SyncAction.PullProfile))
        assertTrue(plan.actions.contains(SyncAction.PullCv("a")))
        assertTrue(plan.actions.contains(SyncAction.PullCv("b")))
        assertEquals(2, plan.merged.versions.size)
        assertEquals(50, plan.merged.profileChangedAt)
    }

    /** A CV that exists on one side only crosses over, in the right direction, and nothing else moves. */
    @Test fun oneSideOnlyCrossesOver() {
        val local = SyncState(doc(cv("a", "A", 10)))
        val remote = SyncState(doc(cv("b", "B", 20)))
        val plan = Sync.merge(local, remote)

        assertEquals(setOf("a", "b"), plan.merged.document.cvs.map { it.id }.toSet())
        assertEquals(listOf(SyncAction.PushCv("a")), plan.actions.filterIsInstance<SyncAction.PushCv>())
        assertEquals(listOf(SyncAction.PullCv("b")), plan.actions.filterIsInstance<SyncAction.PullCv>())
    }

    /**
     * Both sides hold the same CV and have agreed on it before (a base), so this is one CV: the newer change wins,
     * whichever side it is on. Without a base the two copies have never agreed, and the merge keeps both - see
     * twoCvsThatShareAnIdAreBothKept.
     */
    @Test fun newerChangeWinsOnEitherSide() {
        val local = SyncState(doc(cv("a", "Local name", 200)), base = mapOf("a" to 100L))
        val remote = SyncState(doc(cv("a", "Remote name", 100)), base = mapOf("a" to 100L))
        val plan = Sync.merge(local, remote)
        assertEquals("Local name", plan.merged.document.cvs.single().name)
        assertEquals(listOf(SyncAction.PushCv("a")), plan.actions.filterIsInstance<SyncAction.PushCv>())
        assertTrue(plan.actions.filterIsInstance<SyncAction.PullCv>().isEmpty())

        val plan2 = Sync.merge(
            SyncState(doc(cv("a", "Local name", 100)), base = mapOf("a" to 100L)),
            SyncState(doc(cv("a", "Remote name", 200)), base = mapOf("a" to 100L)),
        )
        assertEquals("Remote name", plan2.merged.document.cvs.single().name)
        assertEquals(listOf(SyncAction.PullCv("a")), plan2.actions.filterIsInstance<SyncAction.PullCv>())
        assertTrue(plan2.actions.filterIsInstance<SyncAction.PushCv>().isEmpty())
    }

    /**
     * Conflict copies sit outside the ten ordinary ones. Keeping the losing side of an edit must never be able to push
     * out a save the person actually made, so the two budgets are counted separately.
     */
    @Test fun conflictCopiesDoNotCountTowardTheTenOrdinary() {
        val ordinary = (1L..10L).map { ver(it, "a", it) }
        val conflict = CvVersion(-99L, "a", 99L, cv("a", "the losing side"), "conflict")
        val plan = Sync.merge(SyncState(emptyDoc(), ordinary + conflict), SyncState(emptyDoc()))
        val kept = plan.merged.versions.filter { it.cvId == "a" }

        assertEquals((1L..10L).toSet(), kept.filter { it.reason == null }.map { it.id }.toSet(), "an ordinary save was evicted")
        assertEquals(listOf(-99L), kept.filter { it.reason == "conflict" }.map { it.id })
        assertEquals(11, kept.size, "ten ordinary plus the conflict, not ten in total")
    }

    /** A CV that keeps conflicting holds three copies, newest kept and oldest gone, and nothing dropped is pushed. */
    @Test fun conflictCopiesCapAtThreeOldestDroppedFirst() {
        val conflicts = (1L..4L).map { CvVersion(-it, "a", it * 10, cv("a", "loser $it"), "conflict") }
        val plan = Sync.merge(SyncState(emptyDoc(), conflicts), SyncState(emptyDoc()))
        val kept = plan.merged.versions.filter { it.cvId == "a" }.sortedBy { it.savedAtMillis }

        assertEquals(listOf(-2L, -3L, -4L), kept.map { it.id })
        assertTrue(
            plan.actions.filterIsInstance<SyncAction.PushVersion>().none { it.versionId == -1L },
            "a copy this device dropped must not be pushed to the other one: ${plan.actions}",
        )
    }

    /**
     * Two devices each created a CV while offline and both numbered it the same, so the two arrive under one id without
     * ever having agreed. They are two CVs, not two versions of one: both are kept, and the copy that moves is chosen by
     * content, so the other device makes the same choice instead of fighting over the id.
     */
    @Test fun twoCvsThatShareAnIdAreBothKept() {
        val plan = Sync.merge(SyncState(doc(cv("cv1", "mine"))), SyncState(doc(cv("cv1", "theirs"))))

        assertEquals(
            setOf("mine", "theirs"), plan.merged.document.cvs.map { it.name }.toSet(),
            "one of the two CVs was dropped",
        )
        assertEquals(2, plan.merged.document.cvs.size)
        assertTrue(plan.merged.versions.isEmpty(), "a CV is not a version of another CV: ${plan.merged.versions}")

        val back = Sync.merge(SyncState(doc(cv("cv1", "theirs"))), SyncState(doc(cv("cv1", "mine"))))
        assertEquals(
            plan.merged.document.cvs.associate { it.id to it.name },
            back.merged.document.cvs.associate { it.id to it.name },
            "the two devices must agree on which copy moves, and to which id",
        )
        assertTrue(
            plan.actions.filterIsInstance<SyncAction.PushCv>().any { it.cvId != "cv1" },
            "the moved CV has to be pushed under its new id, or the account keeps only one: ${plan.actions}",
        )
    }

    /** The same id and the same content were never a conflict: two copies of one CV stay one CV. */
    @Test fun theSameContentUnderOneIdIsNotDuplicated() {
        val plan = Sync.merge(SyncState(doc(cv("cv1", "same"))), SyncState(doc(cv("cv1", "same"))))
        assertEquals(1, plan.merged.document.cvs.size)
        assertEquals("cv1", plan.merged.document.cvs.single().id)
    }

    /** Versions from both sides are unioned by id and capped at ten per CV, newest kept. */
    @Test fun versionsUnionAndCapAtTenPerCv() {
        val local = SyncState(emptyDoc(), (1L..7L).map { ver(it, "a", it) })
        val remote = SyncState(emptyDoc(), (4L..12L).map { ver(it, "a", it) })
        val plan = Sync.merge(local, remote)

        val kept = plan.merged.versions.filter { it.cvId == "a" }.map { it.id }
        assertEquals(10, kept.size)
        assertEquals((3L..12L).toList(), kept)
        // versions only one side holds still have to move, or history never catches up after a reinstall
        assertEquals(5, plan.actions.count { it is SyncAction.PullVersion }, "ids 8..12 exist only on the remote side")
    }

    /** Identical state writes nothing at all, which is what keeps a sync tick from costing a request per CV. */
    @Test fun identicalStateWritesNothing() {
        val s = SyncState(doc(cv("a", "A", 10)), listOf(ver(1, "a", 10)), profileChangedAt = 5)
        val plan = Sync.merge(s, s)
        assertTrue(plan.actions.isEmpty(), "no action expected, got ${plan.actions}")
        assertEquals(0, plan.pushes)
        assertEquals(0, plan.pulls)
        assertEquals(s.document, plan.merged.document)
    }

    /** A deletion is not the same as an absence: a CV deleted here must not come back on the next pull. */
    @Test fun aDeletedCvDoesNotComeBack() {
        val local = SyncState(emptyDoc(), deletedAt = mapOf("a" to 300L))
        val remote = SyncState(doc(cv("a", "A", 100)))
        val plan = Sync.merge(local, remote)

        assertTrue(plan.merged.document.cvs.isEmpty(), "the deletion is newer than the remote copy, so it stays deleted")
        assertTrue(plan.actions.filterIsInstance<SyncAction.PullCv>().isEmpty())
        assertTrue(plan.actions.contains(SyncAction.DeleteRemote("a")))
        assertEquals(mapOf("a" to 300L), plan.merged.deletedAt, "the tombstone has to survive the merge, or the next tick resurrects the CV")
    }

    /** The tombstone is not absolute: an edit made after the deletion is a newer fact and the CV comes back. */
    @Test fun anEditAfterADeletionBringsTheCvBack() {
        val local = SyncState(emptyDoc(), deletedAt = mapOf("a" to 100L))
        val remote = SyncState(doc(cv("a", "Edited after the delete", 400)))
        val plan = Sync.merge(local, remote)

        assertEquals(listOf("a"), plan.merged.document.cvs.map { it.id })
        assertTrue(plan.merged.deletedAt.isEmpty())
        assertEquals(listOf(SyncAction.PullCv("a")), plan.actions.filterIsInstance<SyncAction.PullCv>())
    }

    /** Saving a CV stamps that CV and only that CV: the store writes the time with the change, not beside it. */
    @Test fun savingStampsOnlyTheCvThatChanged() {
        val doc = doc(cv("a", "A", 100), cv("b", "B", 200))
        val stamped = Sync.stamp(doc, "b", 900)
        assertEquals(100L, stamped.cvs.first { it.id == "a" }.updatedAtMillis)
        assertEquals(900L, stamped.cvs.first { it.id == "b" }.updatedAtMillis)
        assertEquals(doc, Sync.stamp(doc, "nope", 900), "an unknown id must change nothing")
    }

    /** The sync metadata survives a round trip through its file, or a restart forgets every deletion. */
    @Test fun syncMetaRoundTrips() {
        val m = SyncMeta(profileChangedAt = 77, deletedAt = mapOf("a" to 10L, "b" to 20L))
        assertEquals(m, SyncMetaCodec.decode(SyncMetaCodec.encode(m)))
        assertEquals(SyncMeta(), SyncMetaCodec.decode("{}"))
    }
}
