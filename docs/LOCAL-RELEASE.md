# Local build preflight and optional account access

Use `python3 scripts/local-build.py <Gradle tasks>` for local app builds.
The preflight refuses missing or mismatched Firebase configuration before Gradle.
It checks rafeeq-cv, project number 32466981374, app.cvbuilder.local and the web
OAuth audience. It does not print API keys. Keep google-services.json ignored.

A future Play build must receive this file on its build machine. If Ahmed
explicitly authorizes a GitHub build then, use a repository secret written to the
file before Gradle, or obtain his decision to commit the client configuration.
Neither route is configured now. No Actions build is authorized by this note.

## Product change: optional network account access

INTERNET permission and privacy text change together. Google/Firebase sign-in
contacts Google's servers. Local CV editing remains available without an account.
There are no analytics SDKs or ad SDKs. Cloud CV transfer is not enabled yet:
account isolation, owner-only rules, safe merge persistence and real-device tests
are required first. Photos remain device-local. UI copy must state this present
behavior and must not promise restore before restore works.

Pinned SDK versions target the existing compileSdk 33 / AGP 7.4 build, not the
latest available SDKs. The Play-services sign-in API is transitional and must be
reviewed for migration to Credential Manager before production publication.
No release artifact is being prepared at this stage.
