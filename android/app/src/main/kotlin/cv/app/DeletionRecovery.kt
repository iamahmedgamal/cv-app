package cv.app

import cv.core.AtomicText
import java.io.File

/**
 * Minimal recovery checkpoint for the gap between a completed data wipe and auth-account deletion.
 * The filename is already the router's SHA-256 of the UID; it contains no CV or account details.
 * A failed/cancelled reauthentication keeps the checkpoint. Only the matching account can resume it.
 */
internal class DeletionRecovery(private val filesDir: File) {
    private val pendingInMemory = mutableSetOf<String>()
    private fun marker(uid: String): File = File(File(filesDir, "account-deletion"), LocalCollectionRouter(filesDir).account(uid).name + ".auth-pending")
    private val value = "data-wiped-v1"

    @Synchronized fun pending(uid: String): Boolean =
        uid in pendingInMemory || runCatching { marker(uid).readText() == value }.getOrDefault(false)

    /** Call only after both the confirmed cloud wipe and the local account-folder deletion succeeded. */
    @Synchronized fun dataWiped(uid: String) {
        pendingInMemory += uid
        // A storage failure must not undo a completed wipe or force a second wipe in this process.
        // An explicit retry after restart is still safe through the cloud's idempotent deletion marker.
        runCatching { AtomicText.write(marker(uid), value) }
    }

    /** Cancelling or failing auth deletion is not success and must not discard the recovery checkpoint. */
    @Synchronized fun authFinished(uid: String, success: Boolean) {
        if (!success) return
        pendingInMemory -= uid
        runCatching { marker(uid).delete() }
    }
}
