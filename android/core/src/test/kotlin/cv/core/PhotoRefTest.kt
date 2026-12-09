package cv.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class PhotoRefTest {
    @Test
    fun `a data url written by the web is readable`() {
        val ref = PhotoRef.dataUrl("jpeg", "/9j/4AAQSkZJRg==")
        assertTrue(PhotoRef.isPortable(ref))
        assertEquals("jpeg" to "/9j/4AAQSkZJRg==", PhotoRef.parseDataUrl(ref))
    }

    @Test
    fun `a photo the app would store fits the document budget with room for the text`() {
        // 380 KB of bytes is what a 512 px photo at high quality can reach; base64 adds a third, so the reference lands
        // near 507 KB. Anything the shrink path produces has to stay under the cap, or a CV with a photo stops syncing.
        val bytes = ByteArray(380 * 1024) { 0x41 }
        val url = PhotoRef.dataUrl("jpeg", java.util.Base64.getEncoder().encodeToString(bytes))
        assertTrue(url.length <= PhotoRef.MAX_PHOTO_CHARS, "photo reference was " + url.length + " chars")
        assertTrue(PhotoRef.fitsDocument(url))
        assertFalse(PhotoRef.fitsDocument("data:image/jpeg;base64," + "A".repeat(PhotoRef.MAX_PHOTO_CHARS)))
        assertTrue(PhotoRef.fitsDocument(null))
    }

    @Test
    fun `a device local reference is not portable and is not parsed as one`() {
        assertFalse(PhotoRef.isPortable("blob:p1700000000000"))
        assertNull(PhotoRef.parseDataUrl("blob:p1700000000000"))
    }

    @Test
    fun `junk is refused instead of decoded into a broken picture`() {
        assertNull(PhotoRef.parseDataUrl("data:image/jpeg;base64,"))
        assertNull(PhotoRef.parseDataUrl("data:image/jpeg,rawbytes"))
        assertNull(PhotoRef.parseDataUrl("data:image/;base64,AAAA"))
        assertNull(PhotoRef.parseDataUrl(""))
        assertNull(PhotoRef.parseDataUrl(null))
    }

    @Test
    fun `the mime subtype survives a charset style parameter`() {
        assertEquals("png" to "AAAA", PhotoRef.parseDataUrl("data:image/png;charset=utf-8;base64,AAAA"))
    }
}
