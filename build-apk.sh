#!/usr/bin/env bash
set -euo pipefail
# Toolchain locations come from the environment (JAVA_HOME, ANDROID_HOME / ANDROID_SDK_ROOT).
# If JAVA_HOME is not set, java is taken from PATH.
if [ -z "${ANDROID_HOME:-}" ]; then
  if [ -n "${ANDROID_SDK_ROOT:-}" ]; then export ANDROID_HOME="$ANDROID_SDK_ROOT"
  elif [ -d "$HOME/Android/Sdk" ]; then export ANDROID_HOME="$HOME/Android/Sdk"
  elif [ -d "$HOME/Library/Android/sdk" ]; then export ANDROID_HOME="$HOME/Library/Android/sdk"
  fi
fi
[ -n "${JAVA_HOME:-}" ] && export PATH="$JAVA_HOME/bin:$PATH"
[ -n "${ANDROID_HOME:-}" ] && export PATH="$ANDROID_HOME/build-tools/34.0.0:$PATH"
command -v gradle >/dev/null || { echo "gradle not found: install Gradle 8.7 and add it to PATH" >&2; exit 1; }
command -v java >/dev/null || { echo "java not found: install JDK 17 and set JAVA_HOME" >&2; exit 1; }

VERSION_NAME="${1:-1.0}"
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"
npm run build
mkdir -p android-app/app/src/main/assets/web
rm -rf android-app/app/src/main/assets/web/*
cp -r dist/client/* android-app/app/src/main/assets/web/

cd "$ROOT/android-app"
BUILD_TYPE="${BUILD_TYPE:-release}"   # BUILD_TYPE=debug builds a debug APK signed with the local debug key
if [ "$BUILD_TYPE" = "debug" ]; then gradle assembleDebug --no-daemon; else gradle assembleRelease --no-daemon; fi

mkdir -p "$ROOT/releases"
OUT="$ROOT/releases/orbita-v${VERSION_NAME}.apk"
if [ "$BUILD_TYPE" = "debug" ]; then
  cp app/build/outputs/apk/debug/app-debug.apk "$ROOT/releases/orbita-v${VERSION_NAME}-debug.apk"
  OUT="$ROOT/releases/orbita-v${VERSION_NAME}-debug.apk"
elif [ -f app/build/outputs/apk/release/app-release.apk ]; then
  cp app/build/outputs/apk/release/app-release.apk "$OUT"
else
  OUT="$ROOT/releases/orbita-v${VERSION_NAME}-unsigned.apk"
  cp app/build/outputs/apk/release/app-release-unsigned.apk "$OUT"
  echo "No signing key configured: release APK is UNSIGNED. Sign it with apksigner (see BUILD.md)."
  ls -lh "$OUT"
  sha256sum "$OUT"
  exit 0
fi
apksigner verify --verbose "$OUT"
ls -lh "$OUT"
sha256sum "$OUT"
