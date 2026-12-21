plugins {
    // Same Kotlin version as React Native 0.88's toolchain.
    kotlin("jvm") version "2.2.0"
}

kotlin {
    jvmToolchain(17)
}

dependencies {
    testImplementation(kotlin("test-junit"))
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}

val fixturesDir = rootProject.projectDir.resolve("../../../fixtures/sms").canonicalPath
val banksDir = rootProject.projectDir.resolve("../../../banks").canonicalPath

tasks.test {
    systemProperty("kharcha.fixturesDir", fixturesDir)
    systemProperty("kharcha.banksDir", banksDir)
    systemProperty("kharcha.updateGolden", (findProperty("kharcha.updateGolden") ?: "false").toString())
    inputs.dir(fixturesDir)
    inputs.dir(banksDir)
    testLogging {
        events("failed")
        exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL
        showStandardStreams = false
    }
}
