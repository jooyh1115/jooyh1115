#!/bin/bash
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null; then
  echo "Node.js가 필요합니다. 열리는 페이지에서 설치한 뒤 이 파일을 다시 여세요."
  open https://nodejs.org/ko/download
  exit 1
fi
[ -d node_modules/node-html-parser ] || npm install
echo "앱을 쓰는 동안 이 창을 닫지 마세요. 끄려면 이 창을 닫으면 됩니다."
(sleep 2; open http://localhost:5174) &
node server.js
