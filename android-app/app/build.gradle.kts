import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Release signing is configured outside the repository. Lookup order:
//   1. env ORBITA_KEYSTORE_PROPS = path to a properties file
//   2. android-app/keystore.properties (git-ignored)
// Properties: storeFile=<path to .jks>, storePassword=..., keyAlias=..., keyPassword=...
// Individual env vars override the file: ORBITA_STORE_FILE, ORBITA_STORE_PASSWORD, ORBITA_KEY_ALIAS, ORBITA_KEY_PASSWORD.
val signingPropsFile = listOfNotNull(
    System.getenv("ORBITA_KEYSTORE_PROPS")?.let { file(it) },
    rootProject.file("keystore.properties"),
).firstOrNull { it.exists() }
val signingProps = Properties().apply {
    signingPropsFile?.inputStream()?.use { load(it) }
}
fun signingValue(env: String, key: String, default: String? = null): String? =
    System.getenv(env)?.takeIf { it.isNotBlank() } ?: signingProps.getProperty(key) ?: default
val releaseStoreFile = signingValue("ORBITA_STORE_FILE", "storeFile")
val releaseStorePassword = signingValue("ORBITA_STORE_PASSWORD", "storePassword")
val releaseKeyAlias = signingValue("ORBITA_KEY_ALIAS", "keyAlias", "orbita")
val releaseKeyPassword = signingValue("ORBITA_KEY_PASSWORD", "keyPassword")
val hasReleaseSigning = releaseStoreFile != null && file(releaseStoreFile).exists() && releaseStorePassword != null

android {
    namespace = "com.aibrogame.orbita"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.aibrogame.orbita"
        minSdk = 24
        targetSdk = 34
        versionCode = 19
        versionName = "1.2.16-beta.2"
    }

    signingConfigs {
        create("release") {
            if (hasReleaseSigning) {
                storeFile = file(releaseStoreFile!!)
                storePassword = releaseStorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword ?: releaseStorePassword
            }
            enableV1Signing = false
            enableV2Signing = true
            enableV3Signing = true
        }
    }

    buildTypes {
        release {
            isDebuggable = false
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            // Without a keystore the release APK is left unsigned (sign it yourself with apksigner).
            if (hasReleaseSigning) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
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
}
