import cv.core.*
import app.cv.pdf.projectForRender
import java.io.File
import kotlinx.serialization.json.*
fun main(args:Array<String>){
 val dir=File(args[0]);val fixtureDir=File(args[1]);val locales=Codec.parseLocales(File(dir,"locales.json").readText())
 val cats=Catalogs(File(dir,"i18n").listFiles{f->f.extension=="json"&&!f.name.startsWith("ui")}!!.associate{it.nameWithoutExtension to Codec.parseCatalog(it.readText())})
 var n=0
 for(f in fixtureDir.listFiles{f->f.name.endsWith(".doc.json")}!!.sortedBy{it.name}){
  val doc=Codec.json.decodeFromString(CvDocument.serializer(),f.readText())
  val resolved=VersionedResolver.resolve(doc,doc.cvs[0].id,locales,cats,LayoutVersion.nativeA)
  val raw=Codec.resolvedToElement(resolved)
  val value=if(resolved.style["layoutVersion"]?.jsonPrimitive?.content=="web-legacy")raw else projectForRender(raw)
  File(f.parentFile,f.name.replace(".doc.json",".android.json")).writeText(Codec.json.encodeToString(JsonElement.serializer(),value));n++
  if(f.name.startsWith("style-")){
   val version=resolved.style["layoutVersion"]!!.jsonPrimitive.content
   val variant=resolved.style["variant"]!!.jsonPrimitive.content
   val route=LayoutVersion.route(resolved.templateId,version,variant) as LayoutVersion.Route.Selected
   val margins=resolved.style["margins"]!!.jsonPrimitive.content
   val scale=resolved.style["fontSizeScale"]!!.jsonPrimitive.double
   val accent=resolved.style["accent"]!!.jsonPrimitive.content
   for(level in listOf(0,3)){
    val block=checkNotNull(RenderSnapshot.build(File(dir,"layout-versions/$version.typ").readText(),resolved.templateId,margins,level,false,resolved.dir,scale,accent,route.sha256.take(12),resolved.page,mapOf("A4" to (210.0 to 297.0),"Letter" to (215.9 to 279.4)),variant))
    val snap=projectForRender(Codec.resolvedToElement(resolved.copy(render=block)))
    File(f.parentFile,f.name.replace(".doc.json",".snapshot-$level.json")).writeText(Codec.json.encodeToString(JsonElement.serializer(),snap))
   }
  }
 }
 println("native resolved candidate inputs "+n)
}
