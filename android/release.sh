#!/bin/sh
# 새 버전 배포: release.sh <platforms/android-34> <build-tools> <서명 키.jks>
# public/changes.json 맨 앞에 버전(연월일+그날 순번 01, 02…)과 바뀐 내용을 적고 코드를 커밋한 뒤 실행하고, 생긴 release/ 폴더를 커밋·푸시하면 설치된 앱이 스스로 받아 간다.
set -e
cd "$(dirname "$0")/.."
[ -z "$(git status --porcelain -- . ':!release')" ] || { echo "커밋하지 않은 변경이 있습니다"; exit 1; }
CODE="$(git rev-list --count HEAD)"
mkdir -p release; # 배포 직후 몇 분은 이전 version.json이 보일 수 있어 바로 앞 버전 파일은 남겨 둔다
ls -t release/*.apk 2>/dev/null | tail -n +2 | xargs -r git rm -q --
android/build.sh "$1" "$2" "$3" "release/modio-$CODE.apk"
rm -f release/*.idsig
node -e '
  const { readFileSync, writeFileSync } = require("node:fs");
  const [code, sha256] = process.argv.slice(1);
  const { version, items: notes } = JSON.parse(readFileSync("public/changes.json"))[0];
  writeFileSync("release/version.json", JSON.stringify({ versionCode: Number(code), versionName: version, file: `modio-${code}.apk`, sha256, notes }, null, 1) + "\n");
' "$CODE" "$(sha256sum "release/modio-$CODE.apk" | cut -d' ' -f1)"
cat release/version.json
