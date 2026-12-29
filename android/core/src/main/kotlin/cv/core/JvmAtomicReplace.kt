package cv.core

import java.io.File
import java.nio.file.Files
import java.nio.file.StandardCopyOption

/** Kept separate from the Android API-24 code path; NIO is used only on desktop JVMs. */
internal object JvmAtomicReplace {
    fun move(from: File, to: File) {
        Files.move(from.toPath(), to.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
    }
}
