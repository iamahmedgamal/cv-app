package cv.app

import java.nio.file.Files
import java.io.File
import org.junit.Test
import kotlin.test.*

class LocalOwnershipStoreTest {
    private fun directory() = Files.createTempDirectory("ownership").toFile()
    @Test fun ownerSurvivesReloadAndOtherAccountIsRejected() {
        val dir = directory()
        LocalOwnershipStore(dir).claim("first", true)
        LocalOwnershipStore(dir).requireUploadOwner("first")
        assertFails { LocalOwnershipStore(dir).requireUploadOwner("second") }
        assertFails { LocalOwnershipStore(dir).claim("second", true) }
    }
    @Test fun corruptMetadataFailsClosed() {
        val dir = directory(); File(dir, "ownership.json").writeText("corrupt")
        assertFails { LocalOwnershipStore(dir).requireUploadOwner("first") }
        assertFails { LocalOwnershipStore(dir).claim("first", true) }
    }
    @Test fun declinedClaimLeavesGuestUntouched() {
        val dir = directory()
        assertFails { LocalOwnershipStore(dir).claim("first", false) }
        assertFalse(File(dir, "ownership.json").exists())
        assertNull(LocalOwnershipStore(dir).read().ownerUid)
    }

    @Test fun explicitRepairDoesNotRelabelValidOtherOwner() {
        val dir = directory()
        val owner = LocalOwnershipStore(dir)
        owner.claim("A", true)
        val before = File(dir,"ownership.json").readText()
        assertFails { owner.claimVerifiedCollection("B",true) }
        assertEquals(before, File(dir,"ownership.json").readText())
        assertFalse(dir.listFiles().orEmpty().any { it.name.startsWith("ownership.corrupt.") })
    }
}
