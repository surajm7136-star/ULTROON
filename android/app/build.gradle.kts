plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val serverUrl: String = project.findProperty("ULTRON_SERVER_URL")?.toString()
    ?: "https://YOUR-APP.vercel.app"

// Private ntfy topic (24+ random characters). Empty disables background approval alerts.
val approvalTopic: String = project.findProperty("ULTRON_NTFY_APPROVAL_TOPIC")?.toString() ?: ""

// Release signing. Keep these in ~/.gradle/gradle.properties, never in the repo.
val keystorePath: String? = project.findProperty("ULTRON_KEYSTORE_PATH")?.toString()

android {
    namespace = "com.ultron.app"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.ultron.app"
        minSdk = 26
        targetSdk = 34
        versionCode = 2
        versionName = "1.1"
        buildConfigField("String", "SERVER_URL", "\"$serverUrl\"")
        buildConfigField("String", "NTFY_APPROVAL_TOPIC", "\"$approvalTopic\"")
    }

    signingConfigs {
        create("release") {
            if (keystorePath != null) {
                storeFile = file(keystorePath)
                storePassword = project.findProperty("ULTRON_KEYSTORE_PASSWORD")?.toString()
                keyAlias = project.findProperty("ULTRON_KEY_ALIAS")?.toString()
                keyPassword = project.findProperty("ULTRON_KEY_PASSWORD")?.toString()
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            if (keystorePath != null) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.webkit:webkit:1.11.0")
    implementation("androidx.biometric:biometric:1.1.0")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
}
