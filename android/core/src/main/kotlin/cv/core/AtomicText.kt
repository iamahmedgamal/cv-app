package cv.core

import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.util.Locale

/** Replace a private file only after its full contents reach the filesystem. Never delete the last good copy. */
object AtomicText {
    // Bounded process-local stripes: concurrent writes to the same canonical parent/name must not
    // contend during Windows atomic replaces. No ever-growing path map; unrelated paths usually proceed.
    // Case-fold even on a case-sensitive filesystem: false lock collisions are harmless.
    private val writeLocks = Array(64) { Any() }

    fun write(file: File, text: String) {
        val target = file.absoluteFile
        val parent = target.parentFile ?: throw IOException("No parent directory")
        val key = File(parent.canonicalFile, target.name).path.lowercase(Locale.ROOT)
        val lock = writeLocks[(key.hashCode() and Int.MAX_VALUE) % writeLocks.size]
        synchronized(lock) {
            // Other paths can create this same directory concurrently. A successful concurrent mkdir is not a failure.
            if (!parent.isDirectory && !parent.mkdirs() && !parent.isDirectory) throw IOException("Cannot create directory")
            val tmp = File.createTempFile("cv-", ".tmp", parent)
            try {
                FileOutputStream(tmp).use { out ->
                    out.write(text.toByteArray(Charsets.UTF_8))
                    out.fd.sync()
                }
                // File.renameTo uses POSIX replacement on Android (including API 24/25). On desktop Windows
                // use the JVM provider's atomic replacement, never delete-first, retry blindly or fallback.
                if (System.getProperty("java.vm.name") == "Dalvik" || System.getProperty("java.runtime.name")?.contains("Android") == true) {
                    if (!tmp.renameTo(target)) throw IOException("Cannot replace ${file.name}")
                } else JvmAtomicReplace.move(tmp, target)
            } finally {
                tmp.delete()
            }
        }
    }
}
