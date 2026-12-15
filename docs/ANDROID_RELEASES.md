# Android APKs and updates

Every push to main builds an ARM64 production APK. CI verifies the app ID, embedded bundle and offline manifest before uploading the unsigned diagnostic artifact. Do not install or distribute that artifact.

For signed builds, configure the android-release GitHub Actions environment, restrict deployment to main, and add environment secrets using the existing Kharcha release JKS: KHARCHA_KEYSTORE_BASE64 (base64 of the JKS), KHARCHA_STORE_PASSWORD, KHARCHA_KEY_ALIAS, and KHARCHA_KEY_PASSWORD. Never paste the keystore or its passwords into source, logs or chat. CI refuses to publish a signer that does not match the installed production APK.

To publish, increment version and android.versionCode in app.config.ts for each new release. Run **Kharcha production APK** on main with **Publish a new GitHub Release for this app version** checked. A release includes the signed APK and its SHA-256 checksum. CI does not overwrite an existing release.

In Kharcha, go to **Settings → About → Check for updates**. The system browser opens the latest GitHub Release. Sign in to the private repository, download Kharcha-Android-arm64.apk, and approve the Android installer. Do not uninstall the existing app first. Kharcha itself stays offline and stores no GitHub credentials.
