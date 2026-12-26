#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")/../.."
out="$(mktemp -d)"
trap 'rm -rf "$out"' EXIT
java -m jdk.compiler/com.sun.tools.javac.Main -d "$out" android/app/src/main/java/cv/app/RestoreJournalV2.java services/trash-journal-lab/TrashJournalHostTest.java
java -Djava.io.tmpdir="$out" -cp "$out" cv.app.TrashJournalHostTest parent
