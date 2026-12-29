package cv.app

import cv.core.Draft
import cv.core.Edit
import java.io.File
import java.io.IOException
import java.nio.file.Files
import org.junit.Assert.*
import org.junit.Test

class RestoreTransactionIntegrationTest {
    private fun sandbox(f:(LocalCollectionRouter,File)->Unit) {
        val dir=Files.createTempDirectory("cv-restore-integration-").toFile()
        try {val router=LocalCollectionRouter(dir);f(router,router.guest())}finally{dir.deleteRecursively()}
    }
    private fun old(root:File):FileCvStore {
        val store=FileCvStore(root)
        val d=Edit.emptyDocument("en","Original CV")
        store.save(d,d.cvs.single().id)
        Draft.write(root,Edit.emptyDocument("en","Unsaved original draft"))
        return store
    }
    private fun bytes(root:File)=RestoreJournalV2.FILES.associateWith { n -> File(root,n).takeIf { it.exists() }?.readBytes()?.toList() }
    @Test fun actualStageCommitUsesStoreAndRetiresDraft()=sandbox { router,root ->
        val s=old(root);val d=Edit.emptyDocument("ar","Restored CV")
        s.restoreTransaction(d,emptyList())
        val reopened=SessionCollections(router)
        assertFalse(reopened.recoveryRequired)
        assertEquals("Restored CV",reopened.cvs.load()!!.cvs.single().name)
        assertTrue(reopened.cvs.allVersions().isEmpty())
        assertFalse(File(root,Draft.FILE).exists());assertFalse(File(root,RestoreJournalV2.PENDING).exists())
    }
    @Test fun actualStoreIOExceptionEveryInstallRestoresAllOriginalBytes()=sandbox { _,root ->
        val s=old(root);val b=bytes(root)
        for (i in 0..3){
            try {s.restoreTransaction(Edit.emptyDocument("en","B"),emptyList(),RestoreJournalV2.Fault{n->if(n==i)throw IOException("Injected")});fail("must fail")}
            catch(_:IOException){}
            assertEquals(b,bytes(root));assertFalse(File(root,RestoreJournalV2.PENDING).exists())
        }
    }
    @Test fun processStyleInterruptionEveryInstallRecoversBeforeStoreConstructor()=sandbox { router,root ->
        val s=old(root);val b=bytes(root)
        for(i in 0..3){
            try{FileCvStore(root).restoreTransaction(Edit.emptyDocument("en","B"),emptyList(),RestoreJournalV2.Fault{n->if(n==i)throw IllegalStateException("crash")});fail("must interrupt")}
            catch(_:IllegalStateException){}
            assertTrue(File(root,RestoreJournalV2.PENDING).exists())
            val sealed=FileCvStore(root)
            try{sealed.save(Edit.emptyDocument("en","Wrong"),null);fail("writer must refuse pending journal")}catch(_:IOException){}
            val c=SessionCollections(router);assertFalse(c.recoveryRequired);assertEquals(b,bytes(root))
        }
    }
    @Test fun brokenJournalBlocksOnlyThatCollectionWithoutMutatingFiles()=sandbox { router,root ->
        old(root)
        try{FileCvStore(root).restoreTransaction(Edit.emptyDocument("en","B"),emptyList(),RestoreJournalV2.Fault{n->if(n==0)throw IllegalStateException("crash")});fail("must interrupt")}catch(_:IllegalStateException){}
        assertTrue(File(root,RestoreJournalV2.PENDING+"/document.json").delete())
        val broken=bytes(root)
        val c=SessionCollections(router);assertTrue(c.recoveryRequired)
        try{c.cvs.load();fail("read refused")}catch(_:IOException){}
        assertEquals(broken,bytes(root));assertFalse(c.reopen())
        c.switchTo("synthetic-other"){fail("blocked guest must not flush")}
        assertFalse(c.recoveryRequired)
        c.cvs.save(Edit.emptyDocument("en","Other"),null)
        c.switchTo(null){}
        assertTrue(c.recoveryRequired);assertEquals(broken,bytes(root))
    }
    @Test fun committedRestoreInvalidatesEveryOldStoreHandle()=sandbox { _,root ->
        val oldStore=old(root);val stale=FileCvStore(root)
        oldStore.restoreTransaction(Edit.emptyDocument("en","Replacement"),emptyList())
        try {stale.save(Edit.emptyDocument("en","Wrong"),null);fail("stale writer")}catch(_:IOException){}
        try {stale.load();fail("stale reader")}catch(_:IOException){}
        assertEquals("Replacement",FileCvStore(root).load()!!.cvs.single().name)
    }
    @Test fun duplicateViewModelLeaseBlocksBeforeAnyReadThenAllowsRetry()=sandbox {router,root ->
        old(root);val a=SessionCollections(router,Any());val b=SessionCollections(router,Any())
        assertFalse(a.recoveryRequired);assertTrue(b.recoveryRequired)
        try {b.cvs.load();fail("lease denied")}catch(_:IOException){}
        assertFalse(b.reopen());val oldHandle=a.cvs;a.close();try{oldHandle.save(Edit.emptyDocument("en","Stale closed writer"),null);fail("released writer") }catch(_:IOException){};assertTrue(b.reopen())
        assertEquals("Original CV",b.cvs.load()!!.cvs.single().name);b.close()
    }
    @Test fun restoreStampRejectsChangedAccountRevisionDocumentAndVersions() {
        val d=Edit.emptyDocument("en","A");val s=AppViewModel.BackupRestoreStamp(1,2,3,"uid-a",d)
        assertNotEquals(s,s.copy(epoch=2));assertNotEquals(s,s.copy(revision=3))
        assertNotEquals(s,s.copy(tick=4));assertNotEquals(s,s.copy(uid="uid-b"))
        assertNotEquals(s,s.copy(document=Edit.emptyDocument("en","B")))
    }
}
