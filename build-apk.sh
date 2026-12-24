#!/usr/bin/env bash
set -euo pipefail
export JAVA_HOME=/workspace/tools/jdk-17
export ANDROID_HOME=/home/box/android-sdk
export PATH="$JAVA_HOME/bin:/workspace/tools/gradle-8.7/bin:$ANDROID_HOME/build-tools/34.0.0:$PATH"

VERSION_NAME="${1:-1.0}"
cd /workspace/orbita-sc
npm run build
rm -rf android-app/app/src/main/assets/web/*
cp -r dist/client/* android-app/app/src/main/assets/web/

cd /workspace/orbita-sc/android-app
gradle assembleRelease --no-daemon

mkdir -p /workspace/orbita-sc/releases
OUT="/workspace/orbita-sc/releases/orbita-v${VERSION_NAME}.apk"
cp app/build/outputs/apk/release/app-release.apk "$OUT"
apksigner verify --verbose "$OUT"
ls -lh "$OUT"
sha256sum "$OUT"
