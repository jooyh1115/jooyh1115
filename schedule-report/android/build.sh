#!/bin/sh
# APK 만들기: build.sh <android.jar가 있는 폴더> <build-tools 폴더> <서명 키(.jks)> <출력.apk>
# 서명 키 비밀번호는 환경 변수 KEY_PASS. 같은 키로 서명해야 기존 설치 위에 업데이트된다.
set -e
JAR="$(realpath "$1")/android.jar"; BT="$(realpath "$2")"; KEY="$(realpath "$3")"; OUT="$(realpath -m "$4")"
cd "$(dirname "$0")"
W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT
(cd .. && npm run -s build) && cp -r ../dist "$W/assets"
"$BT/aapt2" compile --dir res -o "$W/res.zip"
"$BT/aapt2" link -o "$W/base.apk" -I "$JAR" --manifest AndroidManifest.xml -A "$W/assets" --java "$W/gen" \
  --min-sdk-version 26 --target-sdk-version 34 --version-code "$(git rev-list --count HEAD)" --version-name "$(node -p 'require("../package.json").version')" "$W/res.zip"
mkdir "$W/cls" "$W/dex"
javac -encoding UTF-8 -source 8 -target 8 -Xlint:-options -bootclasspath "$JAR:$BT/core-lambda-stubs.jar" -d "$W/cls" $(find src "$W/gen" -name '*.java')
"$BT/d8" --release --min-api 26 --lib "$JAR" --output "$W/dex" $(find "$W/cls" -name '*.class')
(cd "$W/dex" && zip -q "$W/base.apk" classes.dex)
"$BT/zipalign" -f 4 "$W/base.apk" "$W/aligned.apk"
"$BT/apksigner" sign --v4-signing-enabled false --ks "$KEY" --ks-pass env:KEY_PASS --out "$OUT" "$W/aligned.apk"
"$BT/apksigner" verify "$OUT" && ls -l "$OUT"
