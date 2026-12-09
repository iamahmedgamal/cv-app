package cv.core

import java.util.Base64
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class PhotoMigrationTest {
    private val encode: (ByteArray) -> String = { Base64.getEncoder().encodeToString(it) }
    private val bytes = byteArrayOf(1, 2, 3, 4)

    @Test
    fun `a device reference becomes the portable shape`() {
        val got = PhotoMigration.portable("blob:p1", { bytes }, encode)
        assertEquals("data:image/jpeg;base64,AQIDBA==", got)
    }

    @Test
    fun `a reference that cannot be read is left alone`() {
        assertNull(PhotoMigration.portable("blob:gone", { null }, encode))
        assertNull(PhotoMigration.portable("blob:empty", { ByteArray(0) }, encode))
    }

    @Test
    fun `an already portable photo is not touched`() {
        assertNull(PhotoMigration.portable("data:image/jpeg;base64,AQIDBA==", { bytes }, encode))
        assertNull(PhotoMigration.portable(null, { bytes }, encode))
        assertNull(PhotoMigration.portable("", { bytes }, encode))
    }

    @Test
    fun `an encoder that throws leaves the reference alone instead of losing the photo`() {
        assertNull(PhotoMigration.portable("blob:p1", { bytes }, { throw IllegalStateException("no encoder") }))
        assertNull(PhotoMigration.portable("blob:p1", { bytes }, { "" }))
    }
}
