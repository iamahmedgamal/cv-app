package cv.app

import java.io.File
import org.junit.Test
import kotlin.test.*

class PhotoStorePathTest {
    @Test fun blobReferencesCannotReadOutsideStoreAndNewNamesDoNotCollide() {
        val dir = createTempDir()
        try {
            val external = File(dir, "private.jpg").apply { writeText("not a profile picture") }
            val photos = PhotoStore(File(dir, "photos"))
            val a = photos.put(byteArrayOf(1,2,3))
            val b = photos.put(byteArrayOf(4,5,6))
            assertNotEquals(a,b)
            assertContentEquals(byteArrayOf(1,2,3),photos.bytes(a))
            assertContentEquals(byteArrayOf(4,5,6),photos.bytes(b))
            assertNull(photos.file("blob:../private"))
            assertNull(photos.file("blob:/"+external.absolutePath))
        } finally { dir.deleteRecursively() }
    }
}
