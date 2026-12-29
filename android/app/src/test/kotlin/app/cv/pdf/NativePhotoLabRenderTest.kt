package app.cv.pdf

import cv.app.BuildConfig
import cv.core.*
import java.io.File
import org.junit.Assume.assumeTrue
import kotlin.test.*
import kotlinx.serialization.json.*

/** Genuine Linux host JNI through the Android candidate caller, not an ARM device result. */
class NativePhotoLabRenderTest {
    private val contracts=File(System.getProperty("contractsDir")?:"../../../contracts")
    private val assets=File("src/main/assets")
    private val synthetic="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAgCAIAAADbtmxLAAAAuUlEQVR4nGNUCnVhGEyAaaAdgA5GHUQIsCBzVikJkm1Q2L33FDuGgWGwhxDVwa1OO2SuWvkhglpo5SA0pyAL4ncWTaIMq2uIlKW+g/DbR1ANlR1EjGvwq6Smg4h3DR71gy7bU81BpAYPLl3DN4SoBUYdRAiMOogQoJqDiKnJidE1fEOIgfRAwqqekerdICKLbFyup36UERNOeNTQJA3hdxN+WepHGTIgo01NWweRAYZ1tqcKGHUQIQAAwgcvErWdacsAAAAASUVORK5CYII="
    private val output=File("build/photo-parity")
    private val locales=Codec.parseLocales(File(contracts,"locales.json").readText())
    private val catalogs=Catalogs(File(contracts,"i18n").listFiles{f->f.extension=="json"&&!f.name.startsWith("ui")}!!.associate{it.nameWithoutExtension to Codec.parseCatalog(it.readText())})
    private fun engine()=PdfBundle.createVersioned({n->if(n.startsWith("pdf/"))File(assets,n).readText()else File(contracts,"layout-versions/$n").readText()}, {n->File(assets,n).readBytes()},JniBackend,JniBackend)
    private fun resolve(lang:String,look:String,version:String,variant:String,visible:Boolean,shape:String):ResolvedCv {
        val doc=Codec.parseDocument(File(contracts,"corpus/cases/"+(if(lang=="ar")"05-ar-minimal.json" else "02-en-experienced.json")).readText())
        val cv=doc.cvs[0]
        val style=JsonObject((cv.style?:JsonObject(emptyMap()))+mapOf("layoutVersion" to JsonPrimitive(version),"variant" to JsonPrimitive(variant),"photoShape" to JsonPrimitive(shape)))
        // Strictly fictional profile for render artifacts; never use a real person's name, contacts or employers.
        fun lt(ar:String,en:String):LText=mapOf("ar" to ar,"en" to en)
        val profile=Profile(
            personal=Personal(fullName=lt("سارة نموذجية","Sara Example"),headline=lt("محللة أعمال","Business analyst"),email="sara@example.invalid",city=lt("القاهرة","Cairo"),photo=synthetic),
            summary=lt("تحليل البيانات وتحسين العمليات ودعم اتخاذ القرار.","Business analysis, process improvement and decision support."),
            experience=listOf(
                Experience("e1",lt("محللة أعمال","Business analyst"),mapOf("und" to "Example Studio"),start="2022-01",end="2025-12",bullets=listOf(Bullet("b1",lt("حللت مؤشرات الأداء وطورت التقارير.","Analysed performance metrics and improved reporting.")))),
                Experience("e2",lt("منسقة عمليات","Operations coordinator"),mapOf("und" to "Example Works"),start="2020-01",end="2021-12",bullets=listOf(Bullet("b2",lt("نظمت سير العمل اليومي.","Coordinated daily workflows."))))
            ),
            education=listOf(Education("ed1",lt("بكالوريوس","Bachelor degree"),lt("إدارة الأعمال","Business administration"),lt("جامعة نموذجية","Example University"),start="2016-09",end="2020-06")),
            skills=listOf(Skill("s1",mapOf("und" to "Excel")),Skill("s2",mapOf("und" to "SQL")),Skill("s3",mapOf("und" to "Power BI"))),
            languages=listOf(Language("l1",lt("العربية","Arabic"),level="native"),Language("l2",lt("الإنجليزية","English"),level="fluent"))
        )
        val sections=listOf("summary","experience","education","skills","languages").mapIndexed{i,k->SectionView(k,k,true,i)}
        val d=doc.copy(profile=profile,cvs=listOf(cv.copy(name="Synthetic layout proof",locale=lang,templateId=look,style=style,render=null,sections=sections,fields=mapOf("personal.photo" to FieldView(visible=visible)),overrides=emptyMap())))
        return VersionedResolver.resolve(d,cv.id,locales,catalogs,LayoutVersion.nativeA)
    }
    private fun images(f:File):Int {
        val p=ProcessBuilder("pdfimages","-list",f.path).redirectErrorStream(true).start()
        val lines=p.inputStream.bufferedReader().readLines();assertEquals(0,p.waitFor(),lines.joinToString("\n"))
        return lines.drop(2).count{it.isNotBlank()}
    }
    private fun checkRender(engine:PdfEngine,name:String,resolved:ResolvedCv,expectPhoto:Boolean):PdfResult {
        val result=engine.renderPdf(resolved,PdfOptions("auto",1))
        val f=File(output,"$name.native.pdf").apply{writeBytes(result.pdf)}
        assertEquals(expectPhoto,images(f)>0,"$name actual PDF image count")
        assertEquals(expectPhoto,result.photoSizeMm!=null,"$name reported image size")
        assertTrue(String(result.pdf,Charsets.ISO_8859_1).contains("tpl-"+FooterNamePolicy.prepare(File(contracts,"layout-versions/${resolved.style["layoutVersion"]!!.jsonPrimitive.content}.typ").readText()).prefix))
        val input=buildJsonObject{
            put("level",result.fitLevel);put("pages",result.pageCount);put("resolved",Codec.resolvedToElement(resolved))
        }
        File(output,"$name.input.json").writeText(Codec.json.encodeToString(JsonObject.serializer(),input))
        return result
    }
    @Test fun actualPhotosHiddenPhotosAndLegacySlotsAcrossBilingualLayouts(){
        assumeTrue(BuildConfig.CV_VERSIONED_EXPORT)
        val host=assertNotNull(System.getProperty("java.library.path").orEmpty().split(File.pathSeparator).map{File(it,"libcvtypst.so")}.firstOrNull{it.isFile},"Verified candidate host JNI missing")
        assertEquals("a4dc71715074f6cd7d11033208b8542f3bb0b2c7c4db3b9f4c48d8757ef952a4",FontPack.sha256(host.readBytes()))
        output.mkdirs()
        output.listFiles{f->f.name.endsWith(".native.pdf")||f.name.endsWith(".input.json")}?.forEach{it.delete()}
        val engine=engine();assertFalse(engine is UnavailablePdfEngine)
        for(lang in listOf("ar","en")){
            for(look in listOf("clean-1","classic-1","minimal-1","executive-1")){
                val visible=resolve(lang,look,"ats-v3","b",true,"round")
                val hidden=resolve(lang,look,"ats-v3","b",false,"round")
                assertNull(hidden.header.photo)
                val a=checkRender(engine,"$lang-$look-visible",visible,true)
                val b=checkRender(engine,"$lang-$look-hidden",hidden,false)
                assertTrue(a.pageCount<=b.pageCount)
            }
            val square=resolve(lang,"clean-1","ats-v3","b",true,"square")
            checkRender(engine,"$lang-clean-square",square,true)
            val historical=resolve(lang,"clean-1","native-legacy","a",true,"round")
            checkRender(engine,"$lang-native-legacy-photo",historical,true)
            val missing=resolve(lang,"clean-1","web-legacy","b",true,"round")
            val drop=checkRender(engine,"$lang-web-legacy-no-slot",missing,false)
            assertTrue(drop.photoDropped);assertEquals("legacy-layout",drop.photoDroppedReason)
        }
        assertEquals(22,output.listFiles{f->f.name.endsWith(".native.pdf")}!!.size)
        println("Actual host JNI photo parity fixtures: 22 exports, all synthetic")
    }
}
