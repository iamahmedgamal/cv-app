package cv.app

import cv.core.Edit
import java.nio.file.Files
import org.junit.Test
import kotlin.test.*

class LocalCollectionRouterTest {
    @Test fun secondAccountAndGuestCannotReadFirstAccountsCollection() {
        val root = Files.createTempDirectory("collections").toFile()
        val router = LocalCollectionRouter(root)
        FileCvStore(router.account("first")).save(Edit.emptyDocument("en", "first private CV"))
        assertEquals("first private CV", FileCvStore(router.current("first")).load()!!.cvs.single().name)
        assertNull(FileCvStore(router.current("second")).load())
        assertNull(FileCvStore(router.current(null)).load())
    }
    @Test fun guestDataNeverMovesToTheFirstSignIn() {
        val root = Files.createTempDirectory("collections").toFile()
        val router = LocalCollectionRouter(root)
        FileCvStore(router.guest()).save(Edit.emptyDocument("ar", "guest CV"))
        assertNull(FileCvStore(router.current("first")).load())
        assertEquals("guest CV", FileCvStore(router.current(null)).load()!!.cvs.single().name)
    }
    @Test fun uidCannotEscapeItsAccountDirectoryAndReloadIsStable() {
        val root = Files.createTempDirectory("collections").toFile()
        val router = LocalCollectionRouter(root)
        val account = router.account("../../outside")
        assertEquals(root.resolve("cv-accounts").canonicalFile, account.canonicalFile.parentFile)
        assertEquals(account, LocalCollectionRouter(root).account("../../outside"))
        assertNotEquals(router.account("first"), router.account("second"))
        assertFails { router.account("") }
    }
}
