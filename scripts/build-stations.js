// 방송미디어통신위원회 허가 현황 CSV → data/stations.json (중계용 '방송보조국'은 제외)
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../data/', import.meta.url);
const csv = readFileSync(new URL('kmcc-radio-20260909.csv', root), 'utf8').replace(/^\uFEFF/, '');

function parseLine(line) {
  const out = [];
  for (const m of line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)) {
    out.push((m[1]?.replaceAll('""', '"') ?? m[2]).trim());
  }
  return out;
}

const REGIONS = [
  ['부산·울산·경남', /부산|울산|창원|마산|진주|경남|KNN|UBC/],
  ['대구·경북', /대구|포항|안동|울릉|경북|TBC/],
  ['광주·전남', /광주|목포|여수|순천|KBC/],
  ['전북', /전주|전북|익산|JTV/],
  ['대전·충청', /대전|청주|충주|충북|충남|TJB|CJB/],
  ['강원', /강릉|춘천|원주|삼척|강원|G1/],
  ['제주', /제주|JIBS/],
];
// 순서대로 첫 일치 항목 사용
const HOMEPAGES = [
  [/엠비씨강원영동/, 'www.mbceg.co.kr'], [/엠비씨경남/, 'www.mbcgn.kr'], [/엠비씨충북/, 'www.mbccb.co.kr'],
  [/광주문화/, 'www.kjmbc.co.kr'], [/대구문화/, 'www.dgmbc.com'], [/대전문화/, 'www.tjmbc.co.kr'],
  [/목포문화/, 'www.mpmbc.co.kr'], [/부산문화/, 'www.busanmbc.co.kr'], [/안동문화/, 'www.andongmbc.co.kr'],
  [/여수문화/, 'www.ysmbc.co.kr'], [/울산문화/, 'www.usmbc.co.kr'], [/원주문화/, 'www.wjmbc.co.kr'],
  [/전주문화/, 'www.jmbc.co.kr'], [/제주문화/, 'www.jejumbc.com'], [/춘천문화/, 'www.chmbc.co.kr'],
  [/포항문화/, 'www.phmbc.co.kr'], [/\(주\)문화방송/, 'www.imbc.com'],
  [/한국방송공사/, 'www.kbs.co.kr'], [/에스비에스/, 'www.sbs.co.kr'], [/한국교육/, 'www.ebs.co.kr'],
  [/CBS/, 'www.cbs.co.kr'], [/가톨릭평화/, 'www.cpbc.co.kr'], [/국제방송교류/, 'www.arirang.com'],
  [/극동방송/, 'www.febc.net'], [/불교방송/, 'www.bbsi.co.kr'], [/원음방송/, 'www.wbsi.kr'],
  [/YTN/, 'radio.ytn.co.kr'], [/도로교통공단/, 'www.tbn.or.kr'], [/국악방송/, 'www.igbf.kr'],
  [/부산광역시/, 'www.befm.or.kr'], [/티비에스/, 'tbs.seoul.kr'], [/광주방송$/, 'www.ikbc.co.kr'],
  [/티제이비/, 'www.tjb.co.kr'], [/울산방송/, 'www.ubc.co.kr'], [/전주방송/, 'www.jtv.co.kr'],
  [/제주방송/, 'www.jibs.co.kr'], [/지원방송/, 'www.g1tv.co.kr'], [/청주방송/, 'www.cjb.co.kr'],
  [/경인방송/, 'www.ifm.kr'], [/글로벌광주/, 'www.gfn.or.kr'],
  [/케이엔엔/, 'www.knn.co.kr'], [/티비씨/, 'www.tbc.co.kr'], [/오비에스/, 'www.obs.co.kr'],
];

// KBS 지역국은 재생 주소를 외부에 주지 않으므로 공식 온에어의 해당 채널로 연결한다.
const KBS_LOCAL = {
  부산: ['10', '21 22 24'], 울산: ['11', '21'], 창원: ['20', '21 22 24'], 진주: ['21', '21'], 대구: ['30', '21 22 24'],
  안동: ['31', '21'], 포항: ['32', '21'], 광주: ['40', '21 22 24'], 목포: ['41', '21 24'], 순천: ['43', '21'],
  전주: ['50', '21 22 24'], 대전: ['60', '21 22 24'], 청주: ['70', '21 22 24'], 충주: ['71', '21 24'],
  춘천: ['80', '21 22 24'], 강릉: ['81', '21 24'], 원주: ['82', '21 24'], 제주: ['90', '21 22 24'],
};
function kbsOnair(rawName) {
  const m = rawName.match(/^KBS(..)(제1|제2)?(?:표준|라디오)?(FM|AM)방송국$/) ?? rawName.match(/^KBS(..)( )(AM)방송국$/);
  const [city, channels] = KBS_LOCAL[m?.[1]] ?? [];
  if (!city) return null;
  const ch = m[2] === '제2' ? '22' : m[2] === '제1' || m[3] === 'AM' ? '21' : '24';
  return channels.includes(ch) ? `https://onair.kbs.co.kr/index.html?sname=onair&stype=live&ch_code=${city}_${ch}` : null;
}

const rows = csv.split(/\r?\n/).slice(1).filter(Boolean).map(parseLine);
const stations = rows.filter((r) => r[4] === '방송국').map((r) => {
  const [no, purpose, owner, rawName, , , , freq, , , note] = r;
  const name = rawName
    .replace(/\s*방송국$/, '')
    .replace(/^교통(?=[가-힣]+FM)/, 'TBN ')
    .replace(/^교통FM$/, 'TBS FM').replace(/^영어FM$/, 'TBS eFM')
    .replace(/(?<=[가-힣A-Z])(?=제\d)/, ' ')
    .replace(/^(KBS|MBC|SBS)(?=[가-힣])/, '$1 ')
    .replace(/(?<=[가-힣])(?=(?:표준)?(?:FM|AM)$)/, ' ')
    .replace(/\s+/g, ' ').trim();
  const onair = kbsOnair(rawName);
  const home = HOMEPAGES.find(([re]) => re.test(owner))?.[1];
  return {
    no: Number(no), name, owner: owner.replace(/\(주\)|㈜|\(재\)|재단법인/g, '').trim(),
    band: /중파/.test(purpose) ? 'AM' : /국제|단파/.test(purpose + rawName) ? 'SW' : 'FM',
    freq, region: REGIONS.find(([, re]) => re.test(rawName))?.[0] ?? '수도권·전국',
    ...(onair && { onair }), ...(home && { home: `https://${home}` }), ...(note && { note }),
  };
});
writeFileSync(new URL('stations.json', root), '[\n' + stations.map((s) => '  ' + JSON.stringify(s)).join(',\n') + '\n]\n');
console.log(`방송국 ${stations.length}곳, 홈페이지 없음: ${stations.filter((s) => !s.home).map((s) => s.owner)}`);
