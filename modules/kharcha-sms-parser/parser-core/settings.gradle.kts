// Standalone JVM build for the platform-free parser core, so its tests run
// without an Android device or emulator. The Expo module's Android build
// compiles the same sources (see ../android/build.gradle).
rootProject.name = "kharcha-sms-parser-core"

pluginManagement {
    repositories {
        gradlePluginPortal()
        mavenCentral()
    }
}

dependencyResolutionManagement {
    repositories {
        mavenCentral()
    }
}
