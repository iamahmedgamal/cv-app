package cv.app

import cv.core.AccountWipe
import cv.core.CvVersion
import cv.core.CvView
import cv.core.Edit
import cv.core.Profile
import cv.core.RemoteStore
import cv.core.SyncState
import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import kotlin.test.*

@RunWith(RobolectricTestRunner::class)
@Config(sdk=[33])
class DeleteRecoveryCallSiteTest {
    private class CountingWipe : RemoteStore, AccountWipe {
        var markerWrites=0
        var cloudDeletes=0
        var failNextList=false
        override fun markDeleted(atMillis:Long) { markerWrites++ }
        override fun listCvIds():List<String> {
            if(failNextList){failNextList=false;error("connection lost")}
            return if(cloudDeletes==0) listOf("remote-cv") else emptyList()
        }
        override fun listVersionIds(cvId:String)=listOf(7L)
        override fun deleteCvDocument(cvId:String) {cloudDeletes++}
        override fun deleteVersionDocument(cvId:String,versionId:Long) {}
        override fun load():SyncState=error("not needed")
        override fun pushProfile(profile:Profile,changedAtMillis:Long)=Unit
        override fun pushCv(cv:CvView)=Unit
        override fun deleteCv(cvId:String,deletedAtMillis:Long)=Unit
        override fun pushVersion(version:CvVersion)=Unit
    }

    @Test fun authCancellationFailureAndRestartNeverRepeatTheCloudOrGuestWipe() = runBlocking {
        val app=RuntimeEnvironment.getApplication()
        val vm=AppViewModel(app)
        val guestId=vm.doc.value.cvs.first().id
        vm.edit(guestId){Edit.renameCv(it,guestId,"guest private sentinel")}
        vm.onSession("A")
        val wipe=CountingWipe()
        vm.remoteFor={uid-> assertEquals("A",uid);wipe}
        assertEquals(1,vm.deleteAccount("A").cvCount)
        assertTrue(vm.deletionPending("A"))
        assertEquals("guest private sentinel",vm.doc.value.cvs.first{it.id==guestId}.name)
        vm.finishAuthDeletion("A",false) // cancellation
        assertEquals(0,vm.deleteAccount("A").total)
        vm.finishAuthDeletion("A",false) // another auth failure
        assertEquals(1,wipe.markerWrites)
        assertEquals(1,wipe.cloudDeletes)
        vm.onSession("B")
        assertFalse(vm.deletionPending("B"))
        assertTrue(runCatching {vm.deleteAccount("A")}.isFailure)
        vm.onSession(null)

        // No transport is needed to continue the auth-only phase after a process restart.
        val restarted=AppViewModel(app)
        restarted.onSession("A")
        assertTrue(restarted.deletionPending("A"))
        assertEquals(0,restarted.deleteAccount("A").total)
        assertEquals("guest private sentinel",restarted.doc.value.cvs.first{it.id==guestId}.name)
        restarted.finishAuthDeletion("A",true)
        assertFalse(restarted.deletionPending("A"))
        restarted.onSession(null)
        assertTrue(runCatching {restarted.deleteAccount("A")}.isFailure)
        assertEquals(1,wipe.markerWrites)
    }

    @Test fun interruptedDataWipeDoesNotSkipUnfinishedDestructionOnExplicitRetry() = runBlocking {
        val app=RuntimeEnvironment.getApplication()
        val vm=AppViewModel(app);vm.onSession("A")
        val wipe=CountingWipe().also{it.failNextList=true}
        vm.remoteFor={wipe}
        assertTrue(runCatching {vm.deleteAccount("A")}.isFailure)
        assertFalse(vm.deletionPending("A"))
        assertEquals(0,wipe.cloudDeletes)
        assertEquals(1,vm.deleteAccount("A").cvCount)
        assertTrue(vm.deletionPending("A"))
        assertEquals(2,wipe.markerWrites)
    }
}
