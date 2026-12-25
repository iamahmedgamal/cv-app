package cv.core

import java.io.File
import java.security.MessageDigest
import kotlin.test.*
import kotlinx.serialization.json.*
import cv.core.LayoutVersion.Origin
import cv.core.LayoutVersion.Route

class LayoutVersionTest {
    @Test fun immutableAssetsAndExplicitSelection() {
        val dir = File(System.getProperty("contractsDir"), "layout-versions")
        val versions = Json.parseToJsonElement(File(dir, "manifest.json").readText()).jsonObject.getValue("versions").jsonObject
        assertEquals(LayoutVersion.hashes.keys, versions.keys)
        for ((id, value) in versions) {
            val row = value.jsonObject
            val hash = row.getValue("sha256").jsonPrimitive.content
            val file = File(dir, row.getValue("template").jsonPrimitive.content)
            assertEquals(hash, MessageDigest.getInstance("SHA-256").digest(file.readBytes()).joinToString("") { "%02x".format(it) })
            assertEquals(hash, LayoutVersion.hashes[id])
            for (variant in row.getValue("variants").jsonArray.map { it.jsonPrimitive.content }) {
                assertEquals(Route.Selected(id, variant, hash), LayoutVersion.route("clean-1", id, variant))
                assertEquals(Route.Selected(id, variant, hash), LayoutVersion.route("clean-1", id, variant, "clean-1", hash.take(12), true, Origin.WEB_LOCAL))
            }
        }
    }
    @Test fun legacyAndAmbiguousImportsDoNotSilentlyFlip() {
        fun route(origin: Origin) = LayoutVersion.route("clean-1", origin = origin)
        assertEquals("a", (route(Origin.NATIVE_LOCAL) as Route.Selected).variant)
        assertEquals("b", (route(Origin.WEB_LOCAL) as Route.Selected).variant)
        assertEquals(Route.ChoiceRequired, route(Origin.UNKNOWN))
        assertEquals("web-legacy", (LayoutVersion.route("clean-1", variant = "a") as Route.Selected).version)
        val old = LayoutVersion.hashes.getValue("native-legacy").take(12)
        assertEquals("native-legacy", (LayoutVersion.route("clean-1", snapshotTemplateId = "clean-1", snapshotHash=old, hasSnapshot=true, origin=Origin.WEB_LOCAL) as Route.Selected).version)
        assertEquals(Route.Blocked("snapshot-variant-conflict"), LayoutVersion.route("clean-1", variant="b", snapshotTemplateId="clean-1",snapshotHash=old,hasSnapshot=true))
        assertEquals(Route.Blocked("snapshot-version-conflict"), LayoutVersion.route("clean-1","ats-v2","a","clean-1",old,true))
        assertEquals(Route.Blocked("snapshot-template-conflict"), LayoutVersion.route("band-1",snapshotTemplateId="clean-1",snapshotHash=old,hasSnapshot=true))
        assertEquals(Route.Blocked("unknown-snapshot-hash"), LayoutVersion.route("clean-1",snapshotTemplateId="clean-1",snapshotHash="000000000000",hasSnapshot=true))
        assertEquals(Route.Blocked("variant-required"), LayoutVersion.route("clean-1","ats-v2"))
    }
    @Test fun nativeLocalCreationPinsProvenanceButUnknownRestoreStaysUnresolved() {
        val doc=Edit.emptyDocument("ar","A CV")
        val pinned=VersionedResolver.pinNativeLocal(doc)
        assertEquals("native-legacy",pinned.cvs[0].style?.get("layoutVersion")?.jsonPrimitive?.content)
        assertEquals("a",pinned.cvs[0].style?.get("variant")?.jsonPrimitive?.content)
        assertEquals(doc.profile,pinned.profile)
        val unknown=VersionedResolver.markUnknown(doc)
        assertEquals("choice-required",unknown.cvs[0].style?.get("layoutVersion")?.jsonPrimitive?.content)
        assertEquals(unknown,VersionedResolver.pinNativeLocal(unknown))
    }

}
