package cv.app

import java.io.File
import kotlinx.coroutines.sync.Mutex

/** Process-wide writer gate; active ViewModels cannot concurrently own the same collection.
 * All persistence, recovery and session switching share lock; sync/deletion/restore share syncLock. */
internal object CollectionWriteGate {
    val lock=Any()
    val syncLock=Mutex()
    private val generations=HashMap<String,Long>()
    private val leases=HashMap<String,Any>()
    private fun key(dir:File)=dir.absoluteFile.normalize().path
    fun generation(dir:File):Long=synchronized(lock){generations[key(dir)]?:0L}
    fun invalidate(dir:File)=synchronized(lock){val k=key(dir);generations[k]=(generations[k]?:0L)+1}
    fun acquire(dir:File,owner:Any?):Boolean=synchronized(lock){
        if(owner==null) true else {
            val k=key(dir);val current=leases[k]
            if(current!=null && current!==owner)false else{leases[k]=owner;true}
        }
    }
    fun release(dir:File,owner:Any?)=synchronized(lock){if(owner!=null&&leases[key(dir)]===owner){leases.remove(key(dir));invalidate(dir)};Unit}
}
