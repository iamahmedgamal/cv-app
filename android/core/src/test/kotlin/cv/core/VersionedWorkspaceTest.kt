package cv.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlinx.serialization.json.*

class VersionedWorkspaceTest {
    @Test fun accountWithoutProvenanceRequiresExplicitChoice() {
        val old=Edit.emptyDocument("ar","Shared")
        val account=VersionedResolver.normalizeWorkspace(old,false)
        assertEquals(LayoutVersion.Route.ChoiceRequired,VersionedResolver.route(account.cvs.single()))
        assertEquals(old.profile,account.profile)
        assertEquals(old.cvs.single().id,account.cvs.single().id)
        assertEquals(account,VersionedResolver.normalizeWorkspace(account,false))
    }
    @Test fun explicitlyNewNativeViewDoesNotPinOtherAccountViews() {
        val old=Edit.emptyDocument("en","Shared")
        val shared=VersionedResolver.normalizeWorkspace(old,false)
        val (next,id)=Edit.addCv(shared,"Native","en")
        val pinned=VersionedResolver.pinNewNativeView(next,id)
        val result=VersionedResolver.normalizeWorkspace(pinned,false)
        assertEquals(LayoutVersion.Route.ChoiceRequired,VersionedResolver.route(result.cvs.first()))
        assertEquals("native-legacy",(VersionedResolver.route(result.cvs.last()) as LayoutVersion.Route.Selected).version)
        assertEquals("a",(VersionedResolver.route(result.cvs.last()) as LayoutVersion.Route.Selected).variant)
        assertEquals(shared.cvs.first(),result.cvs.first())
    }
    @Test fun explicitWebVersionAndSnapshotArePreserved() {
        val old=Edit.emptyDocument("en","Web")
        val cv=old.cvs.single().copy(style=buildJsonObject { put("layoutVersion","web-legacy"); put("variant","b") },
            render=buildJsonObject { put("templateId",old.cvs.single().templateId); put("templateHash",LayoutVersion.hashes.getValue("web-legacy").take(12)) })
        val web=old.copy(cvs=listOf(cv))
        assertEquals(web,VersionedResolver.normalizeWorkspace(web,false))
        assertEquals("web-legacy",(VersionedResolver.route(cv) as LayoutVersion.Route.Selected).version)
    }
    @Test fun offlineKnownNativeAndUnknownRestoreAreSeparated() {
        val old=Edit.emptyDocument("ar","Native")
        val local=VersionedResolver.normalizeWorkspace(old,true)
        assertEquals("native-legacy",(VersionedResolver.route(local.cvs.single()) as LayoutVersion.Route.Selected).version)
        assertNotEquals(old,local)
        val restored=VersionedResolver.markUnknown(old)
        assertEquals(restored,VersionedResolver.normalizeWorkspace(restored,true))
    }
}
