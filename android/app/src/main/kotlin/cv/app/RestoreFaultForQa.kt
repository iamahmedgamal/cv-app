package cv.app

import android.content.Context
import java.io.File
import java.io.IOException

/** Only the separate no-network restore test package can consume this private synthetic fault marker. */
internal object RestoreFaultForQa {
    fun afterInstall(context:Context,dir:File):RestoreJournalV2.Fault {
        if(!BuildConfig.CV_RESTORE_LAB || !BuildConfig.CV_OFFLINE_LAB || context.packageName!="app.cvbuilder.local.lab.restore")
            return RestoreJournalV2.NONE
        val marker=File(dir,".cv-test-crash-after")
        val after=marker.takeIf{it.isFile}?.readText()?.trim()?.toIntOrNull() ?: return RestoreJournalV2.NONE
        if(after !in 0..3) return RestoreJournalV2.NONE
        return RestoreJournalV2.Fault { i ->
            if(i==after){
                if(!marker.delete())throw IOException("Could not retire test fault marker")
                android.os.Process.killProcess(android.os.Process.myPid())
                throw IllegalStateException("Synthetic process termination")
            }
        }
    }
}
