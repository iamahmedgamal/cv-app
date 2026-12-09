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
