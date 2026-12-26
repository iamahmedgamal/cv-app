package cv.app

import cv.core.Draft
import cv.core.Edit
import cv.core.HistoryCodec
import java.io.File
import java.io.IOException
import java.nio.file.Files
import org.junit.Test
import org.junit.Assert.*

class TrashTransactionIntegrationTest {
    private fun sandbox(run:(LocalCollectionRouter,File)->Unit){
        val root=Files.createTempDirectory("cv-trash-integration-").toFile()
        try{val r=LocalCollectionRouter(root);run(r,r.guest())}finally{root.deleteRecursively()}
    }
    private fun seed(root:File):Pair<FileCvStore,String>{
        val store=FileCvStore(root,clock={1000L})
        val first=Edit.emptyDocument("en","Keep")
        val id="synthetic-delete"
        store.save(first.copy(cvs=first.cvs+first.cvs.first().copy(id=id,name="Original")),null)
        return store to id
    }
    private fun captured(root:File)=RestoreJournalV2.TRASH_FILES.associateWith { n->File(root,n).takeIf{it.exists()}?.readBytes()?.toList() }
    private fun setLatestDraft(root:File,store:FileCvStore,id:String):cv.core.CvDocument{
        val d=store.load()!!
        val late=Edit.renameCv(d,id,"Unsaved latest edit")
        Draft.write(root,late)
        return late
    }
    @Test fun deleteCommitsLatestStashAndExplicitIntentTogether()=sandbox { router,root ->
        val (s,id)=seed(root);val latest=setLatestDraft(root,s,id)
        s.trashTransaction(latest,id,false)
        assertThrows(IOException::class.java){s.load()}
        val reopened=SessionCollections(router)
        assertFalse(reopened.recoveryRequired)
        assertTrue(reopened.cvs.load()!!.cvs.none { it.id==id })
        val trash=HistoryCodec.decodeTrash(File(root,"trash.json").readText())
        assertEquals("Unsaved latest edit",trash.single().cv.name)
        assertTrue(reopened.cvs.syncMeta().explicitDeleteIds.contains(id))
        assertFalse(File(root,Draft.FILE).exists())
        assertFalse(File(root,RestoreJournalV2.PENDING).exists())
    }
    @Test fun restoreKeepsOriginalDeleteIdentityAndRetiresStashOnlyWithNewId()=sandbox { router,root ->
        val (s,id)=seed(root);val latest=setLatestDraft(root,s,id)
        s.trashTransaction(latest,id,false)
        val afterDelete=FileCvStore(root,clock={2000L})
        afterDelete.trashTransaction(afterDelete.load()!!,id,true)
        val reopened=SessionCollections(router)
        val versions=reopened.cvs.load()!!.cvs
        val restored=versions.single { it.name=="Unsaved latest edit" }
        assertNotEquals(id,restored.id)
        assertTrue(versions.none { it.id==id })
        assertTrue(reopened.cvs.syncMeta().explicitDeleteIds.contains(id))
        assertTrue(HistoryCodec.decodeTrash(File(root,"trash.json").readText()).isEmpty())
    }
    @Test fun everyDeleteInstallFailureRestoresAllOriginalFilesAndLatestDraft()=sandbox { _,root ->
        val (s,id)=seed(root);val latest=setLatestDraft(root,s,id);val before=captured(root)
        for(i in -1..4){
            assertThrows(IOException::class.java){s.trashTransaction(latest,id,false,RestoreJournalV2.Fault{n->if(n==i)throw IOException("injected")})}
            assertEquals(before,captured(root))
            assertFalse(File(root,RestoreJournalV2.PENDING).exists())
        }
    }
    @Test fun everyRestoreInstallCrashRecoversOriginalStashBeforeAnyStoreOpen()=sandbox { router,root ->
        val (s,id)=seed(root);s.trashTransaction(s.load()!!,id,false)
        val before=captured(root)
        for(i in -1..4){
            val current=FileCvStore(root,clock={2000L})
            assertThrows(IllegalStateException::class.java){current.trashTransaction(current.load()!!,id,true,RestoreJournalV2.Fault{n->if(n==i)throw IllegalStateException("crash")})}
            assertTrue(File(root,RestoreJournalV2.PENDING).exists())
            val sealed=FileCvStore(root)
            assertThrows(IOException::class.java){sealed.load()}
            val recovered=SessionCollections(router)
            assertFalse(recovered.recoveryRequired);assertEquals(before,captured(root))
            assertTrue(HistoryCodec.decodeTrash(File(root,"trash.json").readText()).any { it.id==id })
        }
    }
    @Test fun invalidExistingTrashFailsClosedWithoutCreatingCloudDeleteIntent()=sandbox { _,root ->
        val (s,id)=seed(root);File(root,"trash.json").writeText("broken-json")
        val before=captured(root);assertThrows(Exception::class.java){s.trashTransaction(s.load()!!,id,false)}
        assertEquals(before,captured(root));assertFalse(s.syncMeta().explicitDeleteIds.contains(id))
    }
}
