#!/usr/bin/env bash
set -euo pipefail

# Builds, aligns, signs, and verifies the real MNG MUSIC Android APK (com.mngmusic.app)
# Usage:
#   APP_URL="https://your-domain.com" \
#   KEYSTORE_PATH="/path/to/mng-music-release.jks" \
#   KEYSTORE_PASS="..." \
#   KEY_ALIAS="mngmusic" \
#   KEY_PASS="..." \
#   VERSION_NAME="1.0.0" \
#   VERSION_CODE="1" \
#   ./android-app/native/build-apk.sh

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

APP_URL="${APP_URL:-https://ais-dev-poufpplo4a5kdjq5n4kyt7-236153665948.asia-southeast1.run.app}"
VERSION_NAME="${VERSION_NAME:-1.0.0}"
VERSION_CODE="${VERSION_CODE:-1}"
JAVA_HOME="${JAVA_HOME:-/tmp/android-build/jdk}"
ANDROID_HOME="${ANDROID_HOME:-/tmp/android-build/sdk}"
export JAVA_HOME ANDROID_HOME
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
BUILD_TOOLS="$ANDROID_HOME/build-tools/35.0.0"
PLATFORM_JAR="$ANDROID_HOME/platforms/android-35/android.jar"

KEYSTORE_PATH="${KEYSTORE_PATH:?KEYSTORE_PATH is required}"
KEYSTORE_PASS="${KEYSTORE_PASS:?KEYSTORE_PASS is required}"
KEY_ALIAS="${KEY_ALIAS:-mngmusic}"
KEY_PASS="${KEY_PASS:-$KEYSTORE_PASS}"

OUT_APK="${OUT_APK:-$REPO_ROOT/apk_releases/MNG-MUSIC-v${VERSION_NAME}.apk}"
WORK_DIR="$(mktemp -d /tmp/mng-apk-build.XXXXXX)"
trap 'rm -rf "$WORK_DIR"' EXIT

echo "=== Building MNG MUSIC APK v${VERSION_NAME} (code ${VERSION_CODE}) ==="
echo "Target URL: $APP_URL"

# 1. Stage manifest, resources & Java sources
cp "$SCRIPT_DIR/AndroidManifest.xml" "$WORK_DIR/AndroidManifest.xml"
cp -r "$SCRIPT_DIR/res" "$WORK_DIR/res"
cp -r "$SCRIPT_DIR/src" "$WORK_DIR/src"

# Update version & target URL cleanly
sed -i "s/android:versionCode=\"[0-9]\+\"/android:versionCode=\"${VERSION_CODE}\"/" "$WORK_DIR/AndroidManifest.xml"
sed -i "s/android:versionName=\"[^\"]*\"/android:versionName=\"${VERSION_NAME}\"/" "$WORK_DIR/AndroidManifest.xml"
sed -i "s|CURRENT_VERSION_CODE = [0-9]\+;|CURRENT_VERSION_CODE = ${VERSION_CODE};|" "$WORK_DIR/src/com/mngmusic/app/MainActivity.java"
sed -i "s|MNGMusicAndroid/[^\"]*\"|MNGMusicAndroid/${VERSION_NAME}\"|" "$WORK_DIR/src/com/mngmusic/app/MainActivity.java"

cat > "$WORK_DIR/res/values/strings.xml" <<EOF
<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">MNG MUSIC</string>
    <string name="app_base_url">${APP_URL%/}</string>
</resources>
EOF

# 2. Generate mipmap launcher icons across all Android densities from official emblem
for spec in "mdpi:48" "hdpi:72" "xhdpi:96" "xxhdpi:144" "xxxhdpi:192"; do
  dir="${spec%%:*}"
  size="${spec##*:}"
  mkdir -p "$WORK_DIR/res/mipmap-${dir}"
  convert "$REPO_ROOT/public/pwa-512x512.png" -resize "${size}x${size}" -strip "$WORK_DIR/res/mipmap-${dir}/ic_launcher.png"
  convert "$REPO_ROOT/public/pwa-maskable-512x512.png" -resize "${size}x${size}" -strip "$WORK_DIR/res/mipmap-${dir}/ic_launcher_round.png"
done

# 3. Compile resources & link APK with aapt2
mkdir -p "$WORK_DIR/compiled_res" "$WORK_DIR/gen" "$WORK_DIR/classes" "$WORK_DIR/dex"
"$BUILD_TOOLS/aapt2" compile --dir "$WORK_DIR/res" -o "$WORK_DIR/compiled_res.zip"
"$BUILD_TOOLS/aapt2" link \
  -I "$PLATFORM_JAR" \
  --manifest "$WORK_DIR/AndroidManifest.xml" \
  --java "$WORK_DIR/gen" \
  -o "$WORK_DIR/unsigned-unaligned.apk" \
  "$WORK_DIR/compiled_res.zip"

# 4. Compile Java sources (target Java 11 bytecode for broad Android compatibility)
"$JAVA_HOME/bin/javac" \
  --release 11 \
  -Xlint:-deprecation \
  -cp "$PLATFORM_JAR" \
  -d "$WORK_DIR/classes" \
  "$WORK_DIR/gen/com/mngmusic/app/R.java" \
  "$WORK_DIR/src/com/mngmusic/app/MainActivity.java"

# 5. Convert bytecode to classes.dex using d8
find "$WORK_DIR/classes" -name '*.class' > "$WORK_DIR/classes.list"
"$BUILD_TOOLS/d8" \
  --release \
  --min-api 24 \
  --lib "$PLATFORM_JAR" \
  --output "$WORK_DIR/dex" \
  @"$WORK_DIR/classes.list"

# 6. Insert classes.dex into APK archive cleanly using Python zipfile
python3 - "$WORK_DIR/unsigned-unaligned.apk" "$WORK_DIR/dex/classes.dex" <<'PY'
import sys, zipfile
apk_path, dex_path = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(apk_path, 'a', compression=zipfile.ZIP_DEFLATED) as zf:
    zf.write(dex_path, 'classes.dex')
PY

# 7. Align APK on 4-byte boundaries
"$BUILD_TOOLS/zipalign" -f 4 "$WORK_DIR/unsigned-unaligned.apk" "$WORK_DIR/unsigned-aligned.apk"

# 8. Sign APK using apksigner (v1 + v2 + v3 signing schemes)
mkdir -p "$(dirname "$OUT_APK")"
"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE_PATH" \
  --ks-pass "pass:${KEYSTORE_PASS}" \
  --ks-key-alias "$KEY_ALIAS" \
  --key-pass "pass:${KEY_PASS}" \
  --v1-signing-enabled true \
  --v2-signing-enabled true \
  --v3-signing-enabled true \
  --out "$OUT_APK" \
  "$WORK_DIR/unsigned-aligned.apk"

# 9. Verify alignment, signature, and APK badging
"$BUILD_TOOLS/zipalign" -c 4 "$OUT_APK"
"$BUILD_TOOLS/apksigner" verify --verbose "$OUT_APK"
BADGING="$("$BUILD_TOOLS/aapt2" dump badging "$OUT_APK")"
printf '%s\n' "$BADGING" | head -n 12
ls -lh "$OUT_APK"
sha256sum "$OUT_APK"
