#!/usr/bin/env bash
# Builds a DEBUGGABLE test APK for the GitHub emulator run, signed with a throwaway CI key.
# The owner's release key never leaves his private package and is never used here.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SDK="${ANDROID_HOME:-$ANDROID_SDK_ROOT}"
BT="$(ls -d "$SDK"/build-tools/35.* | sort -V | tail -1)"
LAY="$RUNNER_TEMP/rq-sdk"; mkdir -p "$LAY/platform" "$LAY/build"
ln -sfn "$SDK/platforms/android-35" "$LAY/platform/android-35"
ln -sfn "$BT" "$LAY/build/android-15"
ECJ="$RUNNER_TEMP/ecj.jar"; curl -sSfL -o "$ECJ" https://repo1.maven.org/maven2/org/eclipse/jdt/ecj/3.33.0/ecj-3.33.0.jar
WORK="$RUNNER_TEMP/rq-src"; rm -rf "$WORK"; cp -r "$ROOT" "$WORK"
# CI only: make the app debuggable so Playwright can drive the real WebView.
sed -i 's/<application /<application android:debuggable="true" /' "$WORK/native/android/AndroidManifest.xml"
python3 "$WORK/scripts/build_android.py" --sdk-root "$LAY" --ecj "$ECJ" --keystore "$RUNNER_TEMP/ci-test-key.p12" --create-test-key --output "$ROOT/ci/emulator/rafiq-ci.apk"
