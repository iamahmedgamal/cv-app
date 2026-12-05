pluginManagement {
    repositories {
        gradlePluginPortal()
        google()
        mavenCentral()
    }
}
dependencyResolutionManagement {
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "cv-android"
include(":core")
// The Android app module needs the Android SDK (ANDROID_HOME / local.properties sdk.dir).
// `:core` builds and tests without it, so the app module is only included when an SDK is found.
val sdkDir = System.getenv("ANDROID_HOME") ?: System.getenv("ANDROID_SDK_ROOT")
    ?: file("local.properties").takeIf { it.exists() }?.readLines()?.firstOrNull { it.startsWith("sdk.dir=") }
if (sdkDir != null || settings.providers.gradleProperty("includeApp").isPresent) include(":app")
