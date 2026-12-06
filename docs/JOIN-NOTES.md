# Join notes: what has no home in one tree alone

Written while the CV tree and the web/native tree are still separate. Each line is something the join has to carry,
or that will look like breakage to whoever runs it first.

## arPlural.js belongs to the web tree, not this one

`src/utils/arPlural.js` (blob 41c77d44eadde2a655fd30cbec77089186769139, sha256
ea7af78e7d43681211d4de677be58a00bafaf55d9f7da3a9ca14ab726a29dc61) is the web's file byte for byte. This tree has no
`src/utils/`, so it is not placed here; it goes into the web tree's `src/utils/` as part of the join. Do not create
`src/utils/` here to hold one file.

## ArabicCount is landed, and it is the only count rule

`android/core/src/main/kotlin/cv/core/ArabicCount.kt` is the native-lane file with its package line changed to
`cv.core` and nothing else touched. Zero uses its own form when given, the dual drops the numeral, 3-10 take the
plural, 11 and up take the singular accusative, digits stay Latin. It is landed **uncalled**: the CV has no
counted-noun strings, and none should be invented to give it work. The consumer arrives with the join, from the web
side where arPlural.js has callers.

## Every harness run must name its build

The screenshot harness refuses to write a frame unless given `-PbuildStamp=build=<sha> -PbuildDirty=0`, and fails if
the stamp does not match `git rev-parse --short HEAD` in the tree the test runs in, or if the tree is dirty. That is
deliberate: a frame with no stamp, or one naming another commit, is not evidence. If a harness test fails on a clean
tree, check the two properties before checking the code.

## The check screen is shot inside Page

`check` composes `CheckPanel` inside `Page`, because that is how `CvEditor` hosts it. A panel shot in a bare Box leaves
the area below it unpainted, the window shows through, and one frame came out identical in both themes and looked like
a dark-mode defect. The component shot survives as `check-panel-isolated`, which paints the theme background itself;
entries ending `-isolated` are skipped by the default run.
