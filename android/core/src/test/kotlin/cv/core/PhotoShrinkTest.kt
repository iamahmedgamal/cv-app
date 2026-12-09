package cv.core

import java.awt.image.BufferedImage
import java.io.ByteArrayOutputStream
import java.util.Base64
import java.util.Random
import javax.imageio.ImageIO
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class PhotoShrinkTest {
    @Test
    fun `a camera photo is scaled to the long side and keeps its shape`() {
        assertEquals(640 to 480, PhotoShrink.target(2400, 1800))
        assertEquals(480 to 640, PhotoShrink.target(1800, 2400))
    }

    @Test
    fun `a small photo is never blown up`() {
        assertEquals(300 to 200, PhotoShrink.target(300, 200))
        assertEquals(1 to 1, PhotoShrink.target(1, 1))
        assertEquals(1 to 640, PhotoShrink.target(0, 640))
    }

    @Test
    fun `the real encode of a worst case photo stays under the ceiling`() {
        // Random pixels compress worse than any face, so this is the pessimistic case, encoded through the same numbers
        // the phone uses. If someone raises the size or the quality, this fails instead of a CV quietly failing to sync.
        val w = 2400
        val h = 1800
        val img = BufferedImage(w, h, BufferedImage.TYPE_INT_RGB)
        val rnd = Random(11)
        for (y in 0 until h) for (x in 0 until w) img.setRGB(x, y, rnd.nextInt(0x1000000))
        val (tw, th) = PhotoShrink.target(w, h)
        val scaled = BufferedImage(tw, th, BufferedImage.TYPE_INT_RGB)
        val g = scaled.createGraphics()
        g.drawImage(img, 0, 0, tw, th, null)
        g.dispose()
        val out = ByteArrayOutputStream()
        ImageIO.write(scaled, "jpg", out.also { }).let { }
        // ImageIO needs an explicit quality through its writer to match the phone's 88
        val writer = ImageIO.getImageWritersByFormatName("jpg").next()
        val params = writer.defaultWriteParam
        params.compressionMode = javax.imageio.ImageWriteParam.MODE_EXPLICIT
        params.compressionQuality = PhotoShrink.QUALITY / 100f
        val ios = ImageIO.createImageOutputStream(out.also { it.reset() })
        writer.output = ios
        writer.write(null, javax.imageio.IIOImage(scaled, null, null), params)
        writer.dispose()
        ios.close()
        val encoded = PhotoRef.dataUrl("jpeg", Base64.getEncoder().encodeToString(out.toByteArray()))
        // The JVM encoder runs about 2.6x the phone's for the same image, so the guard here is the JVM ceiling; the
        // phone's own ceiling is measured on libjpeg and recorded in PhotoShrink.
        assertTrue(encoded.length <= PhotoShrink.MAX_ENCODED_CHARS_JVM,
            "encoded photo was " + (encoded.length / 1024) + " KB, JVM ceiling is " + (PhotoShrink.MAX_ENCODED_CHARS_JVM / 1024) + " KB")
        assertTrue(PhotoRef.fitsDocument(encoded))
        println("worst case photo: " + tw + "x" + th + ", " + (out.size() / 1024) + " KB jpeg, " + (encoded.length / 1024) + " KB encoded")
    }
}
