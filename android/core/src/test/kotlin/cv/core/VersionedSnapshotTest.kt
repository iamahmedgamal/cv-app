package cv.core

import java.io.File
import kotlin.test.*
import kotlinx.serialization.json.*

class VersionedSnapshotTest {
    private val root=File(System.getProperty("contractsDir"))
    private val manifest=Json.parseToJsonElement(File(root,"layout-versions/manifest.json").readText()).jsonObject
    private val page=mapOf("A4" to (210.0 to 297.0))
    private fun str(o:JsonObject,k:String)=o.getValue(k).jsonPrimitive.content
    private fun build(look:String,variant:String,level:Int,dir:String="ltr",version:String="ats-v3"):JsonObject {
        val route=LayoutVersion.route(look,version,variant) as LayoutVersion.Route.Selected
        return assertNotNull(RenderSnapshot.build(File(root,"layout-versions/$version.typ").readText(),look,"compact",level,false,dir,1.0,LayoutVersion.colours(route)[look]?:"#141414",route.sha256.take(12),"A4",page,variant))
    }
    @Test fun palettesMatchHistoricalAndCurrentExactRegistries() {
        val palette=manifest.getValue("palettes").jsonObject
        for((k,v) in mapOf("nativeA" to LayoutVersion.nativeA,"webA" to LayoutVersion.webA,"webB" to LayoutVersion.webB))
            assertEquals(v,palette.getValue(k).jsonObject.mapValues{it.value.jsonPrimitive.content})
        fun colours(f:File,field:String)=Json.parseToJsonElement(f.readText()).jsonObject.getValue("templates").jsonObject.getValue("items").jsonObject.mapNotNull{(id,v)->v.jsonObject[field]?.jsonPrimitive?.contentOrNull?.let{id to it}}.toMap()
        assertEquals(LayoutVersion.nativeA,colours(File("../app/src/main/assets/contract/tokens.json"),"colour"))
        assertEquals(LayoutVersion.webA,colours(File(root,"tokens.json"),"colour"));assertEquals(LayoutVersion.webB,colours(File(root,"tokens.json"),"colourB"))
    }
    @Test fun bOverridesAreAfterCompressionAndBandGeometryIsVersioned() {
        for(dir in listOf("ltr","rtl"))for(level in 0..3) {
            val min=build("minimal-1","b",level,dir).getValue("size").jsonObject
            assertEquals("21pt",str(min.getValue("name").jsonObject,"ltr"))
            assertEquals("0.16em",str(min,"track"));assertEquals("19pt",str(min,"secgap"));assertEquals("14pt",str(min,"entrygap"))
            val exec=build("executive-1","b",level,dir).getValue("size").jsonObject
            assertEquals("31pt",str(exec.getValue("name").jsonObject,"ltr"))
            val band=build("organised-1","b",level,dir)
            assertEquals("#E8EEEE",str(band.getValue("band").jsonObject,"fill"));assertEquals("14.5mm",str(band.getValue("margins").jsonObject,"end"))
            assertFalse("band" in build("organised-1","a",level,dir))
            assertEquals(true,build("creative-1","a",level,dir).getValue("band").jsonObject.getValue("reversed").jsonPrimitive.boolean)
            assertEquals(false,build("creative-1","b",level,dir).getValue("band").jsonObject.getValue("reversed").jsonPrimitive.boolean)
            assertEquals("#5B2333",str(build("creative-1","a",level,dir).getValue("band").jsonObject,"fill"))
        }
    }
}
