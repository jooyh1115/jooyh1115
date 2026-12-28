@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js가 필요합니다. 열리는 페이지에서 설치한 뒤 이 파일을 다시 더블클릭하세요.
  start "" https://nodejs.org/ko/download
  pause
  exit /b
)
if not exist node_modules\node-html-parser call npm install
echo 앱을 쓰는 동안 이 창을 닫지 마세요. 끄려면 이 창을 닫으면 됩니다.
start "" /min cmd /c "ping -n 3 127.0.0.1 >nul & start http://localhost:5174"
node server.js
pause
