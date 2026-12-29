# AtomicText concurrency diagnostic and narrowly scoped candidate

Base integrated review commit `00c5a2fa027802504eda72ce045ed729c9e6a30a`. Prior exact integrated Android source compiled, five trash and seven restore tests passed, isolated offline app delete/restart/restore/restart preserved expected fictional CVs and old tombstone/intent. Core 213/214: one unchanged Windows AtomicText concurrent writers test reported nonempty errors, without exception detail. Prior e682064 core 214/214. Not a release verdict.

## Actual Windows reproduction
Targeted Java stress invoked the **exact previously compiled** Kotlin AtomicText/JvmAtomicReplace code (JDK17, Kotlin stdlib2.2.21) with synthetic fixture files in a dedicated QA directory. Initial reproduction captured `java.nio.file.AccessDeniedException` at WindowsFileCopy.move:317 -> WindowsFileSystemProvider.move:293 -> JvmAtomicReplace.move:10 -> AtomicText.write:22. A separate cleanup failure ended that initial run; no data loss was established.

Controlled A/B, 64 rounds × 8 writers, 32 normal launch rounds +32 common-start barrier rounds. Each writer stores distinct 4096-byte content; no real CV or user file:
- unchanged routine: 512 attempts, 6 AccessDeniedException write errors, 0 partial/wrong final bytes, 0 read errors, 0 orphan rounds;
- same exact routine wrapped in an external same-target process-local lock: 512 attempts, 0 write errors, 0 partial/wrong final, 0 read errors, 0 orphan rounds.

This isolates same-target in-process contention as a reproducible failure and lock serialization as a measured mitigation. It does **not** establish data loss, cross-process locking, immunity to external filesystem interference, or Android power-loss durability. The lock is intentionally bounded, not a dynamic path registry.

## Source change
A fixed 64-stripe lock keyed by canonical parent + case-folded filename serializes aliases to private destination files (unrelated paths usually proceed). Keep Android API24-compatible rename and desktop atomic replace exactly as before, fsync before replacement, no delete-first, no fallback, no blind retries. A real filesystem failure remains an error. Concurrent parent creation rechecks the directory after a failed mkdir. Existing test assertion now prints the captured exceptions instead of hiding them; added repeated simultaneous alias writers and independent new-target directory creation assertions.

## Exact patched Kotlin verification (Windows standalone)
Source commit `18e45efd1efae44e7b6f822c76375319c0a70861`. SHA-256 checked the fetched AtomicText.kt and AtomicTextTest.kt against the pinned source before compiling. Used existing cached Kotlin compiler 2.2.21 and JDK17 in an isolated test directory; compiled the exact changed AtomicText and unchanged JvmAtomicReplace source, then ran the same Java 64-round workload on the compiled patch **without an external lock**. Result: 512/512 write attempts, 0 exceptions, 0 partial/wrong final bytes, 0 read errors, 0 orphan rounds. Compiled exact Kotlin AtomicTextTest and directly invoked all five methods: **5/5 pass**, including 32 repeated simultaneous alias rounds (256 writes), concurrent new-parent writes and preservation of original target on failed rename. This was standalone direct test invocation, not a full Gradle suite. No AVD/foreground use.

**Remaining gate:** run the full project core test suite and integrated Android build once the shared build slot is available; no claim that all tests or platforms are certified. No main merge, actual credentials, production changes, deployment or workflows. The prior integrated safety report remains accurate for exact prior source only.
