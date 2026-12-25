// 배포 버전 올리기: node scripts/release.js "바뀐 점 1" "바뀐 점 2"
const fs = require('fs');
const path = require('path');
const pub = path.join(__dirname, '../public');
const notes = process.argv.slice(2);
if (!notes.length) { console.error('바뀐 점을 한 가지 이상 적어주세요.'); process.exit(1); }
const verFile = path.join(pub, 'version.json'), htmlFile = path.join(pub, 'index.html');
const cur = JSON.parse(fs.readFileSync(verFile, 'utf8')), old = cur.version;
const version = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace(/[-T]/g, '.').replace(':', ''); // 한국시간, 예: 2026.12.25.1705
if (!(version > old)) { console.error(`이미 ${old} 버전이에요. 1분 뒤 다시 실행해주세요.`); process.exit(1); }
const html = fs.readFileSync(htmlFile, 'utf8');
const next = html.replace(`APP_VERSION = '${old}'`, `APP_VERSION = '${version}'`).replace(`core.js?v=${old}`, `core.js?v=${version}`);
fs.writeFileSync(htmlFile, next);
fs.writeFileSync(verFile, JSON.stringify({ version, notes, history: [{ version, notes }, ...(cur.history || [])].slice(0, 30) }, null, 2) + '\n');
console.log(`${old} → ${version}`);
