# MNG MUSIC — Android APK Build & Signing Guide

This folder builds a lightweight **signed Android APK** (~5–15 MB) named **MNG MUSIC** with package ID `com.mngmusic.app`.

It preserves all live ETB features (login, ETB wallet, CBE deposits & withdrawals, VIP Grab, tasks, direct referral milestones, and team task commissions) by wrapping your live HTTPS domain with a native Android launcher icon, splash screen, and automatic updates.

> **Important:** Do not change `appId` (`com.mngmusic.app`) and do not lose your release keystore after launch. Using the same package ID and signing key ensures future APK updates install cleanly over older versions without clearing member data.

---

## Option 1: Automated Build with GitHub Actions (Recommended)

1. Push this repository to GitHub.
2. Generate your **release signing keystore** once on any computer with Java installed:
   ```bash
   keytool -genkeypair -v \
     -keystore mng-music-release.jks \
     -alias mngmusic \
     -keyalg RSA -keysize 2048 -validity 10000
   ```
   Back up `mng-music-release.jks` and its passwords somewhere safe offline.
3. Convert the keystore to base64:
   ```bash
   base64 -w 0 mng-music-release.jks
   ```
4. Add these GitHub **Repository Secrets** (`Settings → Secrets and variables → Actions`):
   - `APP_URL` — your live HTTPS domain (e.g. `https://your-new-domain.com`)
   - `ANDROID_KEYSTORE_BASE64` — base64 string of `mng-music-release.jks`
   - `KEYSTORE_PASSWORD` — keystore password
   - `KEY_ALIAS` — `mngmusic`
   - `KEY_PASSWORD` — key password
5. Go to **Actions → Build Signed MNG MUSIC Android APK → Run workflow**, enter `versionName` (e.g. `1.0.0`) and `versionCode` (e.g. `1`).
6. Download the signed `.apk` artifact from the completed workflow run.
7. Open `https://your-new-domain.com/admin` → **Android APK** tab and upload the signed `.apk` file.

---

## Option 2: Local Build with Android Studio / SDK

Requires **JDK 21** and **Android SDK Build-Tools**.

```bash
cd android-app
# capacitor.config.json and native/res/values/strings.xml are pre-configured for https://mngmusic.uk
npm install
npx cap add android
# Copy icon assets from ../public/pwa-512x512.png into Android mipmap/res or use Android Studio Image Asset tool
npx cap sync android
cd android
./gradlew assembleRelease
```

Then align and sign the generated release APK:

```bash
zipalign -f -v 4 app/build/outputs/apk/release/app-release-unsigned.apk MNG-MUSIC-aligned.apk
apksigner sign \
  --ks /path/to/mng-music-release.jks \
  --ks-key-alias mngmusic \
  --out MNG-MUSIC-v1.0.0.apk \
  MNG-MUSIC-aligned.apk
apksigner verify --verbose MNG-MUSIC-v1.0.0.apk
```

Upload `MNG-MUSIC-v1.0.0.apk` via `/admin` → **Android APK** tab (or copy it into `APK_DIR`).

---

## Verify on a Real Android Device

1. Open `https://your-new-domain.com/download` in **Google Chrome** on Android.
2. Tap **Download for Android** and verify the progress bar completes to 100%.
3. Open the downloaded `.apk` from Chrome Downloads.
4. When prompted, allow Chrome to **Install unknown apps**.
5. Install and confirm the launcher icon says **MNG MUSIC**, opens directly to your HTTPS site, and sign-in/ETB wallet/Grab/Tasks all work properly.
6. Confirm the SHA-256 shown on `/download` matches `sha256sum MNG-MUSIC-v1.0.0.apk`.
