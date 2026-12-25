#!/bin/sh
# 앱에 넣을 화면·데이터 모으기: make-assets.sh <출력 폴더>
set -e
cd "$(dirname "$0")/.."
rm -rf "$1"; mkdir -p "$1/public/vendor/pretendard" "$1/data"
cp public/* "$1/public/"
cp data/*.json "$1/data/"
cp node_modules/hls.js/dist/hls.min.js "$1/public/vendor/hls.js"
cp -r node_modules/pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css node_modules/pretendard/dist/web/variable/woff2-dynamic-subset "$1/public/vendor/pretendard/"
