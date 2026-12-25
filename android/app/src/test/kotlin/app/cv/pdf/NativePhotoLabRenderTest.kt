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
        val profile=doc.profile.copy(personal=doc.profile.personal.copy(photo=synthetic),experience=doc.profile.experience.take(1).map{it.copy(bullets=it.bullets.take(1))},education=doc.profile.education.take(1),skills=doc.profile.skills.take(2),languages=doc.profile.languages.take(1))
        val d=doc.copy(profile=profile,cvs=listOf(cv.copy(templateId=look,style=style,render=null,fields=cv.fields+("personal.photo" to FieldView(visible=visible)))))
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
        assertTrue(String(result.pdf,Charsets.ISO_8859_1).contains("tpl-"+LayoutVersion.hashes.getValue(resolved.style["layoutVersion"]!!.jsonPrimitive.content).take(12)))
        val input=buildJsonObject{
            put("level",result.fitLevel);put("pages",result.pageCount);put("resolved",Codec.resolvedToElement(resolved))
        }
        File(output,"$name.input.json").writeText(Codec.json.encodeToString(JsonObject.serializer(),input))
        return result
    }
    @Test fun actualPhotosHiddenPhotosAndLegacySlotsAcrossBilingualLayouts(){
        assumeTrue(BuildConfig.CV_OFFLINE_LAB)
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
