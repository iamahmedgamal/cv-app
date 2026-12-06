# The join: this tree and the lane B reconstruction

This tree is the CV build lane (branch `series5c`, tip a916e9e). A second reconstruction of the same app
was built in parallel on another box and pushed to a different repository, `iamahmedgamal/Rafeeq-cv`, at
ce2af6e. Both trees were compared path by path with `git hash-object`: 685 paths identical, 16 differing,
6 present only here, 1 present only there.

The build lane is strictly ahead on all 16. Every differing product file here carries work the other side
does not have (the undo epoch guard, `SaveBadge`'s weighted single line, the `check.place.row` tag, the
`buildStamp`/`buildDirty` properties, the export no-sections guard, the explicit date stamp), and lane B's
own tests say they were written and never executed. Nothing from lane B replaces anything here, so this is
not a two-way merge: this tree stays whole and lane B contributes exactly one file, the compiled engine.

## The engine binary

`android/app/src/main/jniLibs/arm64-v8a/libcvtypst.so` (51,127,520 bytes, sha256
121defaeae4f1eaf40fda8a985172b9155b30a6a3b1e1515c3cbc7c1a774982e) came from lane B, which was the only
tree that held it. It is loaded by `com.cvapp.pdf.TypstNative` through `System.loadLibrary("cvtypst")` and
packaged as `lib/arm64-v8a/libcvtypst.so` (`jniLibs { useLegacyPackaging = true }`, `abiFilters arm64-v8a`).
Without it every export falls back to `UnavailablePdfEngine` on a phone.

## The ui.* catalogs: keep these bytes, never regenerate them

The two trees' `ui.en.json` / `ui.ar.json` overlays (mirrored in `contracts/i18n` and
`android/app/src/main/assets/contract/i18n`) are not a merge. This tree's catalogs are the strict superset:
394 keys per language against lane B's 393, all 393 shared keys identical in value, and the single added key
is `ui.export.needsSection` in both languages. The 22 keys that exist in Arabic only (`ui.place.ord.*`,
`ui.place.ordm.*`, `ui.fit.pages.two`, `ui.fit.pages.many`) are deliberate, because Arabic has dual and
plural forms English does not, and they are untouched by this join. `android/scripts/gen_ui_strings.py` is
never run, with or without `--write`: it is the one-shot bootstrap that wrote the first catalogs, it has not
been kept in step, and `--write` deletes every key it does not know about (34 English and 56 Arabic as of
this join). Edit the catalog files directly.
