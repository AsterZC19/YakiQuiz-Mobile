#!/usr/bin/env bash
# Zero-Gradle Android APK build script (aapt2 + javac + d8 + zipalign + apksigner)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP="$ROOT/app"
BUILD="$ROOT/build"
DIST="$ROOT/dist"
APK_NAME="${APK_NAME:-YakiQuiz-Android-4.0.3.apk}"

SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
if [[ -z "$SDK" ]]; then
  echo "ERROR: ANDROID_HOME or ANDROID_SDK_ROOT is not set." >&2
  exit 1
fi

BT="${BUILD_TOOLS_DIR:-}"
if [[ -z "$BT" ]]; then
  BT="$(find "$SDK/build-tools" -mindepth 1 -maxdepth 1 -type d -name '34.*' | sort -V | tail -n 1 || true)"
  if [[ -z "$BT" ]]; then
    BT="$(find "$SDK/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -n 1 || true)"
  fi
fi

AJAR="${ANDROID_JAR:-$SDK/platforms/android-34/android.jar}"
if [[ ! -f "$AJAR" ]]; then
  AJAR="$(find "$SDK/platforms" -mindepth 2 -maxdepth 2 -name 'android.jar' | sort -V | tail -n 1 || true)"
fi

if [[ -z "${JAVA_HOME:-}" ]]; then
  JAVA_HOME="$(dirname "$(dirname "$(readlink -f "$(command -v javac)")")")"
fi

for req in "$JAVA_HOME/bin/javac" "$BT/aapt2" "$BT/aapt" "$BT/d8" "$BT/zipalign" "$BT/apksigner" "$AJAR"; do
  if [[ ! -e "$req" ]]; then
    echo "ERROR: missing required tool/file: $req" >&2
    exit 1
  fi
done

echo "JDK : $JAVA_HOME"
echo "BT  : $BT"
echo "AJAR: $AJAR"

rm -rf "$BUILD"
ASSETS="$BUILD/apk-assets"
EXTRA="$BUILD/apk_extra"
mkdir -p "$BUILD/gen" "$BUILD/classes" "$BUILD/dex" "$DIST" "$ASSETS" "$EXTRA"

# Stage assets matching android/build.ps1 rules:
# - Copy app/assets/* except audio and data
# - Copy only app/assets/audio/kana/*.mp3
# - Copy app/assets/data/* except audio.js
shopt -s nullglob
for item in "$APP/assets"/*; do
  name="$(basename "$item")"
  if [[ "$name" == "audio" || "$name" == "data" ]]; then
    continue
  fi
  cp -a "$item" "$ASSETS/"
done

KANA_SRC="$APP/assets/audio/kana"
if [[ ! -d "$KANA_SRC" ]]; then
  echo "ERROR: missing kana audio directory: $KANA_SRC" >&2
  exit 1
fi
KANA_MP3S=("$KANA_SRC"/*.mp3)
if [[ ${#KANA_MP3S[@]} -eq 0 ]]; then
  echo "ERROR: no *.mp3 files found in $KANA_SRC" >&2
  exit 1
fi
mkdir -p "$ASSETS/audio/kana"
cp -a "${KANA_MP3S[@]}" "$ASSETS/audio/kana/"
echo "kana audio: ${#KANA_MP3S[@]} MP3s -> assets/audio/kana"

mkdir -p "$ASSETS/data"
for f in "$APP/assets/data"/*; do
  [[ -f "$f" ]] || continue
  [[ "$(basename "$f")" == "audio.js" ]] && continue
  cp -a "$f" "$ASSETS/data/"
done

JARS=()
if [[ -d "$APP/libs" ]]; then
  JARS=("$APP/libs"/*.jar)
fi
shopt -u nullglob

CLASSPATH="$AJAR"
for j in "${JARS[@]}"; do
  CLASSPATH="$CLASSPATH:$j"
done

echo ""
echo "[1/6] aapt2 compile"
"$BT/aapt2" compile --dir "$APP/res" -o "$BUILD/res.zip"

echo "[2/6] aapt2 link"
"$BT/aapt2" link \
  -o "$BUILD/base.apk" \
  -I "$AJAR" \
  --manifest "$APP/AndroidManifest.xml" \
  -A "$ASSETS" \
  --java "$BUILD/gen" \
  --min-sdk-version 26 \
  --target-sdk-version 34 \
  --version-code 35 \
  --version-name 4.0.3 \
  -0 vvm \
  --auto-add-overlay \
  "$BUILD/res.zip"

echo "[3/6] javac"
find "$BUILD/gen" "$APP/src" -type f -name '*.java' > "$BUILD/sources.txt"
"$JAVA_HOME/bin/javac" \
  -encoding UTF-8 -source 8 -target 8 -nowarn \
  -classpath "$CLASSPATH" \
  -d "$BUILD/classes" \
  "@$BUILD/sources.txt"

echo "[4/6] d8"
"$JAVA_HOME/bin/jar" cf "$BUILD/classes.jar" -C "$BUILD/classes" .
"$BT/d8" --release --min-api 26 --lib "$AJAR" --output "$BUILD/dex" "$BUILD/classes.jar" "${JARS[@]}"

echo "[5/6] package"
ENTRIES=()
shopt -s nullglob
for dex in "$BUILD/dex"/classes*.dex; do
  cp -a "$dex" "$EXTRA/"
  ENTRIES+=("$(basename "$dex")")
done

ABI="arm64-v8a"
ABI_DIR="$APP/jniLibs/$ABI"
if [[ ! -d "$ABI_DIR" ]]; then
  echo "ERROR: missing native library directory: $ABI_DIR" >&2
  exit 1
fi
NATIVE_LIBS=("$ABI_DIR"/*.so)
if [[ ${#NATIVE_LIBS[@]} -eq 0 ]]; then
  echo "ERROR: no .so files found in $ABI_DIR" >&2
  exit 1
fi
mkdir -p "$EXTRA/lib/$ABI"
for lib in "${NATIVE_LIBS[@]}"; do
  cp -a "$lib" "$EXTRA/lib/$ABI/"
  ENTRIES+=("lib/$ABI/$(basename "$lib")")
done
shopt -u nullglob

(
  cd "$EXTRA"
  "$BT/aapt" add "$BUILD/base.apk" "${ENTRIES[@]}"
)
"$BT/zipalign" -p -f 4 "$BUILD/base.apk" "$BUILD/aligned.apk"

echo "[6/6] sign"
KS="${YQ_KEYSTORE_PATH:-$ROOT/keystore/debug.jks}"
KS_PASS="${YQ_KEYSTORE_PASS:-changeit}"
KEY_PASS="${YQ_KEY_PASS:-$KS_PASS}"

if [[ ! -f "$KS" ]]; then
  mkdir -p "$(dirname "$KS")"
  "$JAVA_HOME/bin/keytool" \
    -genkeypair \
    -keystore "$KS" \
    -alias yakiquiz \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -storepass "$KS_PASS" \
    -keypass "$KEY_PASS" \
    -dname "CN=YakiQuiz Android, OU=Personal, O=YakiQuiz, L=Tokyo, C=JP"
  echo "  generated ephemeral keystore: $KS"
fi

OUT_APK="$DIST/$APK_NAME"
rm -f "$OUT_APK"

SIGN_ARGS=(
  sign
  --ks "$KS"
  --ks-pass "pass:$KS_PASS"
  --key-pass "pass:$KEY_PASS"
  --v1-signing-enabled true
  --v2-signing-enabled true
  --v3-signing-enabled true
  --out "$OUT_APK"
)
if [[ -n "${YQ_KEY_ALIAS:-}" ]]; then
  SIGN_ARGS+=(--ks-key-alias "$YQ_KEY_ALIAS")
fi
SIGN_ARGS+=("$BUILD/aligned.apk")

"$BT/apksigner" "${SIGN_ARGS[@]}"

echo ""
echo "=== verify ==="
"$BT/apksigner" verify --print-certs "$OUT_APK"
"$BT/aapt" dump badging "$OUT_APK" | head -n 6
ls -lh "$OUT_APK"
