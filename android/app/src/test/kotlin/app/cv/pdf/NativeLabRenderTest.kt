package app.cv.pdf

import cv.app.BuildConfig
import cv.core.Catalogs
import cv.core.Codec
import cv.core.Resolver
import java.io.File
import org.junit.Assume.assumeTrue
import kotlin.test.*

/** Real candidate Linux JNI tests using the existing Android caller. Not an Android device render. */
class NativeLabRenderTest {
    private val contracts = File(System.getProperty("contractsDir") ?: "../../../contracts")
    private val assets = File("src/main/assets")
    private val template = File(assets, "pdf/template.typ").readText()
    private val fonts = FontPack.verified(File(assets,"pdf/fonts.lock.json").readText(), { n -> File(assets,"pdf/$n").readBytes() })
    private fun render(caseFile: String): Pair<ByteArray,List<Pair<Int,Int>>> {
        val locales = Codec.parseLocales(File(contracts,"locales.json").readText())
        val catalogs = Catalogs(File(contracts,"i18n").listFiles { f -> f.extension=="json" && !f.name.startsWith("ui") }!!
            .associate { it.nameWithoutExtension to Codec.parseCatalog(it.readText()) })
        val doc = Codec.parseDocument(File(contracts,"corpus/cases/$caseFile").readText())
        val resolved = Resolver.resolve(doc,doc.cvs[0].id,locales,catalogs)
        val trace = mutableListOf<Pair<Int,Int>>()
        val backend = TypstBackend { t,d,l,f,foot ->
            JniBackend.render(t,d,l,f,foot).also { trace += foot to it.second }
        }
        return TypstPdfEngine(template,fonts,backend).render(resolved,template) to trace
    }
    private fun extract(pdf: ByteArray): String {
        assertEquals("%PDF",String(pdf,0,4,Charsets.ISO_8859_1))
        assertTrue(String(pdf,Charsets.ISO_8859_1).contains("tpl-"+FooterNamePolicy.prepare(template).prefix))
        val file = File.createTempFile("cvlab-",".pdf")
        return try {
            file.writeBytes(pdf)
            val p = ProcessBuilder("pdftotext",file.path,"-").redirectErrorStream(true).start()
            val text=p.inputStream.bufferedReader().readText()
            assertEquals(0,p.waitFor())
            text
        } finally { file.delete() }
    }
    @Test fun actualCandidateProducesEnglishAndArabicPdfAndUsesFooterSecondPassForMultipage() {
        assumeTrue(BuildConfig.CV_VERSIONED_EXPORT)
        // AGP appends debug/native-test search paths; the JVM loads the first matching library.
        val host = assertNotNull(System.getProperty("java.library.path").orEmpty().split(File.pathSeparator)
            .map { File(it, "libcvtypst.so") }.firstOrNull { it.isFile }, "candidate host JNI library missing from search path")
        assertEquals("a4dc71715074f6cd7d11033208b8542f3bb0b2c7c4db3b9f4c48d8757ef952a4",FontPack.sha256(host.readBytes()))
        val (en,enTrace)=render("02-en-experienced.json")
        assertEquals(listOf(0),enTrace.map{it.first})
        assertTrue(extract(en).contains(Regex("[A-Za-z]{4,}")))
        val (ar,arTrace)=render("06-ar-multi-page.json")
        assertTrue(arTrace.first().second>=2)
        assertEquals(listOf(0,1),arTrace.map{it.first})
        assertTrue(arTrace.last().second>=2)
        val text=extract(ar)
        assertTrue(text.contains(Regex("[\\u0600-\\u06FF]{2,}")))
        assertFalse(text.contains(Regex("[\\u064B-\\u065F\\u0670]")))
        println("Actual host JNI legacy template: EN trace=$enTrace; AR trace=$arTrace; candidate footer second pass verified")
    }
}
