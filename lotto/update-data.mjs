// 당첨번호를 내려받아 검증한 뒤 data.js로 저장합니다. 실행: node lotto/update-data.mjs
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const URL_ALL = 'https://raw.githubusercontent.com/smok95/lotto/main/results/all.json';
// curl은 HTTPS_PROXY 환경변수를 그대로 따릅니다.
const all = JSON.parse(execFileSync('curl', ['-fsS', '-m', '60', URL_ALL], { maxBuffer: 1 << 26 }));

const rows = all.map((d, i) => {
  const no = i + 1;
  const date = new Date(Date.UTC(2002, 11, 7) + i * 7 * 864e5).toISOString().slice(0, 10);
  const n = [...d.numbers].sort((a, b) => a - b);
  const set = new Set([...n, d.bonus_no]);
  const bad = d.draw_no !== no ? '회차 순서' : d.date.slice(0, 10) !== date ? `날짜 ${d.date}`
    : n.length !== 6 || set.size !== 7 || [...set].some(x => !Number.isInteger(x) || x < 1 || x > 45) ? '번호' : '';
  if (bad) throw new Error(`${no}회 데이터 이상: ${bad}`);
  const prizes = [0, 1, 2, 3, 4].map(k => d.divisions?.[k]?.prize ?? 0);
  return [...n, d.bonus_no, d.divisions?.[0]?.winners ?? 0, ...prizes];
});
writeFileSync(new URL('./data.js', import.meta.url),
  '// 한 줄이 한 회차(1회부터): 번호 6개, 보너스, 1등 인원, 1~5등 1인당 당첨금(원, 세전)\n'
  + `// 출처: ${URL_ALL}\nglobalThis.LOTTO_DATA = [\n${rows.map(r => JSON.stringify(r)).join(',\n')}\n];\n`);
console.log(`${rows.length}회까지 저장했습니다.`);
