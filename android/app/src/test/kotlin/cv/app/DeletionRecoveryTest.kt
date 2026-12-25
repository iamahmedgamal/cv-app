package cv.app

import java.nio.file.Files
import org.junit.Test
import kotlin.test.*

class DeletionRecoveryTest {
    @Test fun cancelledOrFailedReauthenticationRetainsOnlyTheMatchingAccountsCheckpoint() {
        val dir = Files.createTempDirectory("cv-deletion-recovery").toFile()
        val recovery = DeletionRecovery(dir)
        assertFalse(recovery.pending("A"))
        recovery.dataWiped("A")
        recovery.authFinished("A",false)
        assertTrue(recovery.pending("A"))
        assertFalse(recovery.pending("B"))
        // Process restart does not forget that the destructive phase already completed.
        val restarted = DeletionRecovery(dir)
        assertTrue(restarted.pending("A"))
        restarted.authFinished("B",true)
        assertTrue(restarted.pending("A"))
        restarted.authFinished("A",false)
        assertTrue(restarted.pending("A"))
        restarted.authFinished("A",true)
        assertFalse(restarted.pending("A"))
        restarted.authFinished("A",true) // repeating completion is harmless
        assertFalse(DeletionRecovery(dir).pending("A"))
    }

    @Test fun aCorruptCheckpointDoesNotAuthorizeSkippingTheWipe() {
        val dir = Files.createTempDirectory("cv-deletion-corrupt").toFile()
        val recovery = DeletionRecovery(dir)
        recovery.dataWiped("A")
        val record = java.io.File(dir,"account-deletion").listFiles()!!.single()
        assertTrue(record.name.matches(Regex("[0-9a-f]{64}\\.auth-pending")))
        record.writeText("bad checkpoint")
        assertFalse(DeletionRecovery(dir).pending("A"))
    }
}
