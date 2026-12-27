package app.cv.pdf

import com.cvapp.pdf.TypstNative
import cv.app.BuildConfig
import cv.core.*
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory
import org.junit.Assume.assumeTrue
import kotlin.math.abs
import kotlin.test.*

/** Actual verified host JNI, old source compared with new derivative. Not Android-device proof. */
class NativeFooterNameRenderTest {
    private val contracts=File(System.getProperty("contractsDir") ?: "../../../contracts")
    private val assets=File("src/main/assets/pdf")
    private val fonts=FontPack.verified(File(assets,"fonts.lock.json").readText(),{ File(assets,it).readBytes() })
    private val locales=Codec.parseLocales(File(contracts,"locales.json").readText())
    private val catalogs=Catalogs(File(contracts,"i18n").listFiles { f -> f.extension=="json" && !f.name.startsWith("ui") }!!.associate { it.nameWithoutExtension to Codec.parseCatalog(it.readText()) })
    private val sentinel="FooterProofUnique"
    private data class Word(val text:String,val x:Double,val y:Double)
    private fun words(pdf:ByteArray):List<List<Word>> {
        val file=File.createTempFile("footer-synthetic-",".pdf")
        try {
            file.writeBytes(pdf)
            val p=ProcessBuilder("pdftotext","-bbox",file.path,"-").start()
            val xml=p.inputStream.readBytes();val err=p.errorStream.bufferedReader().readText();assertEquals(0,p.waitFor(),err)
            val factory=DocumentBuilderFactory.newInstance().apply {
                setFeature("http://apache.org/xml/features/nonvalidating/load-external-dtd",false)
                setFeature("http://xml.org/sax/features/external-general-entities",false)
                setFeature("http://xml.org/sax/features/external-parameter-entities",false)
            }
            val pages=factory.newDocumentBuilder().parse(xml.inputStream()).getElementsByTagName("page")
            return (0 until pages.length).map { i ->
                val body=(pages.item(i) as org.w3c.dom.Element).getElementsByTagName("word")
                (0 until body.length).map { j -> val e=body.item(j) as org.w3c.dom.Element;Word(e.textContent,e.getAttribute("xMin").toDouble(),e.getAttribute("yMin").toDouble()) }
            }
        } finally { file.delete() }
    }
    @Test fun actualMultipageFooterKeepsPageLabelsAndHeaderAcrossFrozenLayouts() {
        assumeTrue(BuildConfig.CV_VERSIONED_EXPORT)
        val host=assertNotNull(System.getProperty("java.library.path").orEmpty().split(File.pathSeparator).map{File(it,"libcvtypst.so")}.firstOrNull{it.isFile})
        assertEquals("a4dc71715074f6cd7d11033208b8542f3bb0b2c7c4db3b9f4c48d8757ef952a4",FontPack.sha256(host.readBytes()))
        val fixture=Codec.parseDocument(File(contracts,"corpus/cases/06-ar-multi-page.json").readText());val cv=fixture.cvs.first()
        for(lang in listOf("ar","en")) for ((version,sourceHash) in LayoutVersion.hashes){
            val doc=fixture.copy(cvs=listOf(cv.copy(locale=lang,templateId="clean-1",render=null)))
            val base=Resolver.resolve(doc,cv.id,locales,catalogs)
            val input=base.copy(header=base.header.copy(name=listOf(Run(sentinel,"ltr","text")),photo=null))
            val source=File(contracts,"layout-versions/$version.typ").readText();val prepared=FooterNamePolicy.prepare(source)
            val baseline=TypstBackend { t,d,l,f,foot -> TypstNative.renderLevelFoot(t,d,l,f.toTypedArray(),sourceHash.take(12),foot).let{NativePost.finish(it.pdf,sourceHash.take(12)) to it.pageCount} }
            val old=TypstPdfEngine(source,fonts,baseline).render(input,source)
            val now=TypstPdfEngine(source,fonts,JniBackend).render(input,source)
            assertTrue(String(now,Charsets.ISO_8859_1).contains("tpl-"+prepared.prefix))
            val a=words(old);val b=words(now);assertTrue(a.size>1,"$version/$lang must exercise footer");assertEquals(a.size,b.size)
            for(i in a.indices){
                val oldName=assertNotNull(a[i].filter{it.text==sentinel}.maxByOrNull{it.y},"baseline footer name missing")
                val baselineLabels=a[i].filter{abs(it.y-oldName.y)<3 && it.text!=sentinel}.sortedBy{it.x}
                assertTrue(baselineLabels.isNotEmpty(),"page label missing on original")
                val newLabels=b[i].filter{abs(it.y-oldName.y)<3}.sortedBy{it.x}
                assertEquals(baselineLabels.map{it.text},newLabels.map{it.text},"page labels changed: $version/$lang ${i+1}")
                assertTrue(baselineLabels.zip(newLabels).all{(x,y)->abs(x.x-y.x)<1.0&&abs(x.y-y.y)<1.0},"page label position changed")
                assertFalse(b[i].any{it.text==sentinel&&abs(it.y-oldName.y)<3},"name still in footer/PDF text")
            }
            assertTrue(b.first().any{it.text==sentinel},"body name vanished")
        }
    }
}
