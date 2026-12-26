package cv.core

import java.io.File
import java.io.FileOutputStream
import java.io.IOException

/** Replace a private file only after its full contents reach the filesystem. Never delete the last good copy. */
object AtomicText {
    fun write(file: File, text: String) {
        val parent = file.absoluteFile.parentFile ?: throw IOException("No parent directory")
        if (!parent.isDirectory && !parent.mkdirs()) throw IOException("Cannot create directory")
        val tmp = File.createTempFile("cv-", ".tmp", parent)
        try {
            FileOutputStream(tmp).use { out ->
                out.write(text.toByteArray(Charsets.UTF_8))
                out.fd.sync()
            }
            // File.renameTo uses POSIX replacement on Android (including API 24/25). On desktop Windows it can fail
            // when the target already exists; use the JVM provider's atomic replacement, never delete-first or fallback.
            if (System.getProperty("java.vm.name") == "Dalvik" || System.getProperty("java.runtime.name")?.contains("Android") == true) {
                if (!tmp.renameTo(file.absoluteFile)) throw IOException("Cannot replace ${file.name}")
            } else JvmAtomicReplace.move(tmp, file.absoluteFile)
        } finally {
            tmp.delete()
        }
    }
}
