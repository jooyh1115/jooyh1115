#!/bin/sh
# 새 버전 배포: release.sh <platforms/android-34> <build-tools> <서명 키.jks>
# 먼저 코드를 커밋한 뒤 실행하고, 생긴 release/ 폴더를 커밋·푸시하면 설치된 앱이 스스로 받아 간다.
set -e
cd "$(dirname "$0")/.."
[ -z "$(git status --porcelain -- . ':!release')" ] || { echo "커밋하지 않은 변경이 있습니다"; exit 1; }
CODE="$(git rev-list --count HEAD)"
mkdir -p release; rm -f release/*.apk release/*.idsig
android/build.sh "$1" "$2" "$3" "release/modio-$CODE.apk"
rm -f release/*.idsig
printf '{"versionCode":%s,"versionName":"0.1.%s","file":"modio-%s.apk","sha256":"%s"}\n' "$CODE" "$CODE" "$CODE" "$(sha256sum "release/modio-$CODE.apk" | cut -d' ' -f1)" > release/version.json
cat release/version.json
