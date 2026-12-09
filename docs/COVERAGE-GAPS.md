# Coverage gaps

Things this machine cannot prove, recorded so nobody reads a green suite as more than it is.

## Tests excluded from the default run

Gradle skips these classes with "no property points at the tree or binary they need", because they need the native
PDF binary or a fixture tree that is not present here:

- `cv.app.PdfImportHostTest`
- `cv.app.PdfImportSweepTest`
- `cv.app.WarningBreakdownTest`
- `com.cvapp.pdf.TypstNativeSmokeTest`
- `com.cvapp.pdf.LongTokenRenderTest`
- `com.cvapp.pdf.AllCasesRenderTest`

They are excluded, not passed. The PDF export path has no automated coverage on this machine; the only PDF evidence
from here is the stubbed page count the screenshot harness supplies.

## Not provable without a device

- The delete-account flow end to end: local wipe, then the device copy, then the Firebase account with reauth.
  Unit and Robolectric tests prove each piece and the screen's behaviour; the sequence on a phone is unproven.
- Sign-in against the real Google client, and whether a token refresh mid-delete behaves.

## Suite size

The full suite is 293 tests (193 in `:core`, 100 in `:app`), all executed and green at the same commit, run as two
gradle invocations. A single invocation that runs both modules and the Robolectric harness at once dies with
`Gradle build daemon disappeared unexpectedly` on this machine, after roughly 237 tests, with no test failing. That is
an environment limit here, not a result about the code.
