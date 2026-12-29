package cv.core

import app.cv.pdf.*
import java.io.File
import kotlin.test.*
import kotlinx.serialization.json.*

class PhotoFitCandidateTest {
    private val fixture = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8E8AAAAASUVORK5CYII="
    private fun resolved(visible: Boolean = true, version: String = "ats-v3"): ResolvedCv {
        val file = File(System.getProperty("contractsDir"), "corpus/expected/05-ar-minimal.resolved.json")
        val cv = Codec.json.decodeFromString(ResolvedCv.serializer(), file.readText())
        return cv.copy(templateId="clean-1", header=cv.header.copy(photo=if (visible) fixture else null),
            style=JsonObject(cv.style + mapOf("layoutVersion" to JsonPrimitive(version),"variant" to JsonPrimitive("a"),"photoShape" to JsonPrimitive("round"))),render=null)
    }
    @Test fun allSizesMatchRegistryAndRoundAliasIsVersioned() {
        val t = Json.parseToJsonElement(File(System.getProperty("contractsDir"), "tokens.json").readText()).jsonObject
        val items = t.getValue("templates").jsonObject.getValue("items").jsonObject
        assertEquals(items.mapValues { it.value.jsonObject.getValue("photo").jsonObject.getValue("sizeMm").jsonPrimitive.int }, PhotoFit.sizesMm)
        assertEquals(listOf(22.0,19.0,16.0,14.0),PhotoFit.candidates(resolved()).map{it.sizeMm})
        assertEquals("circle",PhotoFit.candidates(resolved()).first().shape)
        assertEquals("round",PhotoFit.candidates(resolved(version="web-legacy")).first().shape)
        assertTrue(PhotoFit.candidates(resolved(visible=false)).isEmpty())
        val bad=resolved().copy(header=resolved().header.copy(photo="data:image/png;base64,%%%"))
        assertFailsWith<PdfUnavailableException>{PhotoFit.candidates(bad)}
    }
    @Test fun fitTextFirstAndTryLargestPhotoWithoutAddingPages() {
        val textCalls = mutableListOf<Pair<Int,Int>>()
        val photoCalls = mutableListOf<Pair<Double,Int>>()
        val bare=TypstBackend{_,_,level,_,foot -> textCalls+=level to foot; byteArrayOf(level.toByte()) to if(level==0) 3 else 2}
        val photo=PhotoTypstBackend{_,_,level,_,foot,p ->
            assertEquals(1,level)
            photoCalls+=p.sizeMm to foot
            byteArrayOf(p.sizeMm.toInt().toByte()) to if(p.sizeMm>19.0) 3 else 2
        }
        val result=TypstPdfEngine("tpl",emptyList(),bare,photo).renderPdf(resolved(),PdfOptions("auto",2))
        assertEquals((0..3).toList(),textCalls.map{it.first}.distinct())
        assertEquals(listOf(22.0 to 0,22.0 to 1,19.0 to 0,19.0 to 1),photoCalls)
        assertEquals(19.0,result.photoSizeMm);assertEquals(2,result.pageCount);assertEquals(3,result.naturalPages)
        assertFalse(result.photoDropped);assertEquals(19,result.pdf.first().toInt())
    }
    @Test fun photoThatNeverFitsIsReportedAndHiddenPhotoNeverSent() {
        var calls=0
        val bare=TypstBackend{_,_,_,_,_->byteArrayOf(1) to 1}
        val photo=PhotoTypstBackend{_,_,_,_,_,_->calls++;byteArrayOf(2) to 2}
        val engine=TypstPdfEngine("tpl",emptyList(),bare,photo)
        val dropped=engine.renderPdf(resolved(),PdfOptions())
        assertTrue(dropped.photoDropped);assertNull(dropped.photoSizeMm)
        assertEquals(1,dropped.pdf.first().toInt());assertEquals(8,calls)
        val hidden=engine.renderPdf(resolved(visible=false),PdfOptions())
        assertFalse(hidden.photoDropped);assertNull(hidden.photoSizeMm);assertEquals(8,calls)
    }
}
