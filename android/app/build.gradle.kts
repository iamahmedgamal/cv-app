import java.security.MessageDigest

plugins {
    id("com.google.gms.google-services") apply false
    id("com.android.application")
    kotlin("android")
    kotlin("plugin.serialization")
    id("org.jetbrains.kotlin.plugin.compose")
}
if (file("google-services.json").exists()) {
    apply(plugin = "com.google.gms.google-services")
}

// A deliberately offline, debug-only engine lab; never substitute the main library or signing identity.
val offlineLab = providers.gradleProperty("cvOfflineLab").orNull == "true"
// Renderer capability and account/network isolation are independent.
val requestedVersionedExport = providers.gradleProperty("cvVersionedExport").orNull
check(requestedVersionedExport == null || requestedVersionedExport in setOf("true", "false")) { "cvVersionedExport must be true or false" }
check(!offlineLab || requestedVersionedExport != "false") { "Offline lab requires the strict versioned renderer" }
val versionedExport = offlineLab || requestedVersionedExport == "true"
val aiPolicyLab = providers.gradleProperty("cvAiPolicyLab").orNull == "true"
val onboardingLab = providers.gradleProperty("cvOnboardingLab").orNull == "true"
val restoreLab = providers.gradleProperty("cvRestoreLab").orNull == "true"
val voiceLab = providers.gradleProperty("cvVoiceLab").orNull == "true"
check(!voiceLab || (offlineLab && !aiPolicyLab && !onboardingLab && !restoreLab && (project.findProperty("cvPackageId")==null || project.findProperty("cvPackageId")=="app.cvbuilder.local"))) { "Voice draft QA requires dedicated offline debug lab" }
check(!restoreLab || (offlineLab && !aiPolicyLab && !onboardingLab && (project.findProperty("cvPackageId")==null || project.findProperty("cvPackageId")=="app.cvbuilder.local"))) { "Restore QA requires separate offline debug lab" }
check(!onboardingLab || (offlineLab && !aiPolicyLab && (project.findProperty("cvPackageId")==null || project.findProperty("cvPackageId")=="app.cvbuilder.local"))) { "Onboarding QA requires separate no-network debug lab" }
check(!aiPolicyLab || offlineLab) { "AI policy preview is isolated to the offline debug lab" }
val aiConnectedLab = providers.gradleProperty("cvAiConnectedPolicyLab").orNull == "true"
check(!aiConnectedLab || (offlineLab && aiPolicyLab)) { "Connected mock must be explicitly isolated" }
val aiLabPort = if (aiConnectedLab) requireNotNull(providers.gradleProperty("cvAiPolicyLabPort").orNull?.toIntOrNull()).also {
    check(it in 1024..65535) { "Connected mock endpoint must use an explicit ephemeral lab port" }
} else 0
check(!aiConnectedLab || (project.findProperty("cvPackageId") == null || project.findProperty("cvPackageId") == "app.cvbuilder.local")) {
    "Connected mock has one dedicated package"
}
val labNativePath = providers.gradleProperty("cvLabNativeDir").orNull
val onlineNativePath = providers.gradleProperty("cvVersionedNativeDir").orNull
check(labNativePath == null || offlineLab) { "cvLabNativeDir is only for the offline lab" }
check(onlineNativePath == null || (versionedExport && !offlineLab)) { "cvVersionedNativeDir requires an explicit online versioned candidate" }
val versionedNativeDir = if (versionedExport) file(requireNotNull(if (offlineLab) labNativePath else onlineNativePath) {
    "Versioned export requires a separately materialized, validated candidate native directory"
}) else null
if (versionedExport) {
    val candidate = requireNotNull(versionedNativeDir).resolve("arm64-v8a/libcvtypst.so")
    check(candidate.isFile) { "Versioned native candidate is missing" }
    val hash = MessageDigest.getInstance("SHA-256").digest(candidate.readBytes()).joinToString("") { "%02x".format(it) }
    check(hash == "e168baa299c6204870a5a0163c7d1a5435d9857eb97f8f03d810428706b67ba6") { "Versioned native candidate SHA-256 mismatch" }
}

android {
    namespace = "cv.app"
    compileSdk = 36
    defaultConfig {
        applicationId = ((project.findProperty("cvPackageId") as String?) ?: "app.cvbuilder.local") + if (aiConnectedLab) ".lab.ai" else if (onboardingLab) ".lab.onboarding" else if (restoreLab) ".lab.restore" else if (voiceLab) ".lab.voice" else if (offlineLab) ".lab" else ""
        if (!file("google-services.json").exists()) {
            resValue("string", "default_web_client_id", "")
        }
        buildConfigField("boolean", "CV_OFFLINE_LAB", offlineLab.toString())
        buildConfigField("boolean", "CV_VERSIONED_EXPORT", versionedExport.toString())
        buildConfigField("boolean", "CV_AI_POLICY_LAB", aiPolicyLab.toString())
        buildConfigField("boolean", "CV_ONBOARDING_LAB", onboardingLab.toString())
        buildConfigField("boolean", "CV_RESTORE_LAB", restoreLab.toString())
        buildConfigField("boolean", "CV_VOICE_LAB", voiceLab.toString())
        buildConfigField("boolean", "CV_AI_CONNECTED_LAB", aiConnectedLab.toString())
        buildConfigField("int", "CV_AI_LAB_PORT", aiLabPort.toString())
        minSdk = 24
        targetSdk = 36
        versionCode = 2
        versionName = "0.1.1-local"
    }
    buildTypes {
        debug { isMinifyEnabled = false }
        release {
            isMinifyEnabled = false // Ahmed 19:05: size does not matter; no R8, so nothing can be stripped that fails only at runtime
            isShrinkResources = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
        // No release/store build in this project phase: local debug builds only.
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }
    testOptions { unitTests { isIncludeAndroidResources = true } }
    buildFeatures { compose = true; buildConfig = true }
    if (versionedExport) {
        sourceSets.getByName("main").jniLibs.setSrcDirs(listOf(requireNotNull(versionedNativeDir)))
        sourceSets.getByName("debug").assets.srcDir(file("../../contracts/layout-versions"))
    }
    if (offlineLab) {
        sourceSets.getByName("debug").manifest.srcFile(if (aiConnectedLab) "src/connectedPolicyLab/AndroidManifest.xml" else if (voiceLab) "src/voiceDraftLab/AndroidManifest.xml" else "src/offlineLab/AndroidManifest.xml")
        sourceSets.getByName("debug").res.srcDir(if (aiConnectedLab) "src/connectedPolicyLab/res" else if(onboardingLab) "src/onboardingLab/res" else if(restoreLab) "src/restoreLab/res" else "src/offlineLab/res")
        if (aiPolicyLab) sourceSets.getByName("debug").assets.srcDir("src/aiPolicyLab/assets")
    }
    packaging {
        resources.excludes += "/META-INF/{AL2.0,LGPL2.1}"
        // AGP 8.5.1+ supports 16KiB page-aligned, uncompressed libraries in APKs derived from an AAB.
        jniLibs { useLegacyPackaging = false }
    }
    defaultConfig { ndk { abiFilters += "arm64-v8a" } }
    lint { abortOnError = false; checkReleaseBuilds = false }
}

androidComponents {
    beforeVariants(selector().withBuildType("release")) { variant ->
        if (versionedExport) variant.enable = false // strict candidate remains debug-only until independently validated for release
    }
}

kotlin {
    jvmToolchain(17)
    compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_11) }
}

dependencies {
    implementation(platform("com.google.firebase:firebase-bom:32.7.4"))
    implementation("com.google.firebase:firebase-auth")
    implementation("com.google.firebase:firebase-firestore")
    implementation("com.google.android.gms:play-services-auth:20.7.0")
    implementation("com.tom-roush:pdfbox-android:2.0.27.0") // PDF text for the importer (lane D). UNPROVEN on a phone.
    implementation(project(":core"))
    implementation("androidx.core:core-ktx:1.10.1")
    implementation("androidx.activity:activity-compose:1.7.2")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.6.2")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.6.2")
    implementation(platform("androidx.compose:compose-bom:2023.06.01"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-core")
    implementation("com.google.zxing:core:3.5.2")
    testImplementation(kotlin("test"))
    testImplementation("org.robolectric:robolectric:4.11.1") // host JVM tests: Android Context for the PDF import path and Compose screenshots
    testImplementation("androidx.compose.ui:ui-test-junit4")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
}

tasks.withType<Test>().configureEach {
    // The build box has 1 GB of RAM. Running the Robolectric screenshot tests (PickerShotTest) alongside the other app
    // tests exhausts the default test heap: the PickerShotTest XML comes out 0 bytes and the task fails with
    // "Could not write XML test results". Cap the test JVM at 768m and keep the drawn shots small (PickerShotTest uses
    // qualifiers h1400dp for the 320dp shot and h1200dp for the wide shot). If a future test needs a bigger bitmap,
    // shrink the qualifier height rather than raising this - there is no RAM for a larger heap on this box.
    maxHeapSize = "768m"
    // JNI smoke test: load the x86_64 host build of libcvtypst. -PnativeSoDir=<dir holding libcvtypst.so>
    (project.findProperty("nativeSoDir") as String?)?.let { systemProperty("java.library.path", it) }
    (project.findProperty("contractsDir") as String?)?.let { systemProperty("contractsDir", it) }
    // The screenshot harness refuses to write a frame that does not name the commit that drew it. Those two values have to
    // reach the test JVM, not the Gradle JVM: -D on the command line stops at Gradle, which is why the harness could never
    // run here. Pass -PbuildStamp="build=<short sha>" -PbuildDirty=0 on a clean tree.
    (project.findProperty("buildStamp") as String?)?.let { systemProperty("buildStamp", it) }
    (project.findProperty("buildDirty") as String?)?.let { systemProperty("buildDirty", it) }
    (project.findProperty("importFixturesDir") as String?)?.let { systemProperty("importFixturesDir", it) }
    (project.findProperty("buildStamp") as String?)?.let { systemProperty("buildStamp", it) }
    (project.findProperty("buildDirty") as String?)?.let { systemProperty("buildDirty", it) }

    // Suites that need a tree or a binary which is not in this repository. They read a property in a field initialiser
    // or load libcvtypst through JNI, so without the property they throw inside the test and the run reads as a
    // regression. Same rule as core/build.gradle.kts: exclude only when the property is absent, and print the exclusion
    // by name, so a missing directory or .so can never look like a failure or a pass.
    val needsImportFixturesDir = listOf(
        "cv.app.PdfImportHostTest",
        "cv.app.PdfImportSweepTest",
        "cv.app.WarningBreakdownTest"
    )
    val needsNativeSoDir = listOf(
        "com.cvapp.pdf.TypstNativeSmokeTest",
        "com.cvapp.pdf.LongTokenRenderTest",
        "com.cvapp.pdf.AllCasesRenderTest",
        "app.cv.pdf.NativeLabRenderTest",
        "app.cv.pdf.NativePhotoLabRenderTest",
        "app.cv.pdf.NativeFooterNameRenderTest"
    )
    val excluded = mutableListOf<String>()
    if (project.findProperty("importFixturesDir") == null) excluded += needsImportFixturesDir
    if (project.findProperty("nativeSoDir") == null) excluded += needsNativeSoDir
    if (excluded.isNotEmpty()) {
        filter { excluded.forEach { excludeTestsMatching(it) } }
        doFirst {
            logger.lifecycle("EXCLUDED, not run (no property points at the tree or binary they need): " + excluded.joinToString(", "))
        }
    }

    // A failure has to say what it expected, not just where it threw: without this a failing assertEquals prints only
    // the class and the line, which is not enough to tell a regression from a test that was never true.
    testLogging { events("passed", "failed", "skipped"); exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL }
}
