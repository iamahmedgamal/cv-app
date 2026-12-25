plugins {
    kotlin("jvm")
    kotlin("plugin.serialization")
}
dependencies {
    api("org.jetbrains.kotlinx:kotlinx-serialization-json:1.6.2")
    implementation("net.sf.kxml:kxml2:2.3.0")
    testImplementation(kotlin("test"))
}
java {
    sourceCompatibility = JavaVersion.VERSION_11
    targetCompatibility = JavaVersion.VERSION_11
}
kotlin {
    jvmToolchain(17)
    compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_11) }
}
tasks.test {
    useJUnitPlatform()
    // Frozen contracts folder (read only). Override with -PcontractsDir=/path
    val dir = (project.findProperty("contractsDir") as String?) ?: file("../../contracts").absolutePath
    systemProperty("contractsDir", dir)
    (project.findProperty("importerDir") as String?)?.let { systemProperty("importerDir", it) }
    (project.findProperty("labDir") as String?)?.let { systemProperty("labDir", it) }
    (project.findProperty("cvrenderBin") as String?)?.let { systemProperty("cvrenderBin", it) }

    // Suites that need a binary or a tree that does not live in this repo. They are excluded only
    // when the property pointing at it is absent, and the exclusion is printed by name, so a green
    // run never hides a test it did not run. Pass the property and they run as before.
    val needsCvrenderBin = listOf("cv.core.PdfWrapperTest", "cv.core.MarksProjectionTest", "cv.core.ArDatesHostTest")
    val needsImporterDir = listOf("cv.core.ImporterTest", "cv.core.ImportPipelineTest")
    val excluded = mutableListOf<String>()
    if (project.findProperty("cvrenderBin") == null) excluded += needsCvrenderBin
    if (project.findProperty("importerDir") == null) excluded += needsImporterDir
    if (excluded.isNotEmpty()) {
        filter { excluded.forEach { excludeTestsMatching(it) } }
        doFirst {
            logger.lifecycle("EXCLUDED, not run (no property points at the binary or tree): " + excluded.joinToString(", "))
        }
    }
    testLogging { events("passed", "failed", "skipped"); showStandardStreams = false }
}
