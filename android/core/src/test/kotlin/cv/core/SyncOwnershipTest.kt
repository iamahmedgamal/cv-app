package cv.core

import kotlin.test.*

class SyncOwnershipTest {
    @Test fun loginDoesNotClaimUnownedData() {
        assertFalse(SyncOwnership().permitsUpload("first"))
        assertFails { SyncOwnership().claim("first", consent = false) }
    }
    @Test fun firstExplicitClaimSurvivesRestart() {
        val claimed = SyncOwnership().claim("first", consent = true)
        assertTrue(SyncOwnershipCodec.decode(SyncOwnershipCodec.encode(claimed)).permitsUpload("first"))
    }
    @Test fun signingIntoSecondAccountNeverPermitsFirstAccountsData() {
        val first = SyncOwnership().claim("first", consent = true)
        assertFalse(first.afterSignOut().permitsUpload("second"))
        assertFails { first.claim("second", consent = true) }
        assertEquals("first", first.ownerUid)
    }
    @Test fun signOutAndMissingAuthenticationNeverPermitUpload() {
        val first = SyncOwnership("first")
        assertFalse(first.afterSignOut().permitsUpload(null))
        assertEquals(first, first.afterSignOut())
    }
}
