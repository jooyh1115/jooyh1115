// 정식 이름: 일정에 흔히 적는 줄임말
const OUTLETS = {
  조선일보: '조선', 중앙일보: '중앙', 동아일보: '동아', 한국일보: '한국', 경향신문: '경향 경향TV', 한겨레: '한겨레신문', 국민일보: '국민', 서울신문: '서울',
  세계일보: '세계', 문화일보: '문화', 내일신문: '내일', 매일경제: '매경 매일경제신문', 한국경제: '한경 한국경제신문', 서울경제: '서경', 머니투데이: '머투',
  파이낸셜뉴스: '파뉴', 헤럴드경제: '헤경 헤럴드', 아시아경제: '아경', 아주경제: '', 이데일리: '', 디지털타임스: '디타', 전자신문: '', 조선비즈: '',
  연합뉴스: '연합', 뉴시스: '', 뉴스1: '뉴스원', 뉴스핌: '', 연합뉴스TV: '연합TV 연뉴TV 연뉴', KBS: '한국방송', MBC: '문화방송', SBS: '', EBS: '', YTN: '', JTBC: '',
  MBN: '', TV조선: '티비조선', 채널A: '채널에이', CBS: '', 노컷뉴스: '노컷', BBS: '불교방송 BBS불교방송', TBS: '', OBS: '', 오마이뉴스: '오마이', 프레시안: '', 미디어오늘: '',
  시사IN: '시사인', 시사저널: '', 주간조선: '', 월간조선: '', 월간중앙: '', 신동아: '', 주간경향: '', 한겨레21: '', 더팩트: '', 데일리안: '', 쿠키뉴스: '',
  경인일보: '경인', 경기일보: '', 인천일보: '', 중부일보: '', 기호일보: '', 부산일보: '', 국제신문: '', 매일신문: '', 영남일보: '', 강원일보: '', 광주일보: '', 전남일보: '',
};
const ALIAS = new Map(Object.entries(OUTLETS).flatMap(([full, short]) => [full, ...short.split(' ')].filter(Boolean).map((a) => [a.toUpperCase(), full])));
const BY_LENGTH = [...ALIAS.keys()].sort((a, b) => b.length - a.length);
// 지명이나 보통 말로도 쓰여, 이름이 확실할 때만 언론사로 보는 줄임말
const WEAK = /^(조선|중앙|동아|한국|국민|서울|세계|문화|내일|경인|경향|연합)$/;
const AFTER_NAME = /^(오찬|만찬|조찬|저녁|점심|차담|티타임|면담|인터뷰|미팅|참석|배석|동석|등|외)$/;
const GENERIC = /^[가-힣A-Z]{1,8}(일보|신문|방송|뉴스|경제|투데이|타임스|타임즈|저널|통신|TV)$/;
const SURNAMES = '김이박최정강조윤장임한오서신권황안송류유전홍고문양손배백허남심노하곽성차주우구민진나지엄채원천방공현함변염여추도소석선설마길연위표명기반라왕금옥육인맹제모탁국어은편용예경봉사부가복태목형피두감음빈동온호범좌팽승간상시갈단견당';
const NAME = new RegExp(`^(?:(?:남궁|황보|제갈|선우|독고|사공|서문)[가-힣]{1,2}|[${SURNAMES}][가-힣]{1,2})$`);
// 성씨로 시작하지만 이름이 아닌 말
const NOT_NAME = new Set(`오찬 만찬 조찬 오전 오후 정오 석식 중식 조식 신임 전임 선임 전문 전직 현직 지역 지방 주재 현장 정치 경제 사회 문화 국제 국회 방문 방송 방금 인사 이사 이후 이전 이날 이번 예정 예산 면담
 회의 회동 모임 식사 저녁 점심 차담 티타임 인터뷰 주간 주요 주말 고문 공보 홍보 대변인 정책 정당 정국 정례 조간 석간 신문 신문사 신년 신규 유튜브 한정식 한식당 전체 전원 일동 동석 동행 참석 상견례 장소 시간 시청 구청 도청
 여의도 광화문 서울시 인천시 경기도 강원도 제주도 강남구 강서구 강동구 강북구 구로구 금천구 노원구 도봉구 동작구 마포구 성동구 성북구 송파구 양천구 용산구 은평구 종로구 중랑구 서초구 관악구 광진구
 이사장 구청장 시의원 구의원 도의원 국회의 전문가 노동자 유권자 지지자 주차장 박물관 백화점 우체국 방송국 편집국 현충원 정치인 경제인 고깃집 최고위 여기자 남기자 원내 원외 간사 지난 지난번 지난주 지난달 지난해 이번주 이번달 이전에 이후에 현재 전날 당일 당시 신입 신문기자 방송사 통신사 경제지 지방지 지역지 주요지 주간지 조간지 석간지 공중파 여러 여성 남성 유명 방문한 진행 진행자 담당 간단 간담 단체 단독 사진 시사 시민 상임 국장 부장 차장 기타 음식점 양식당`.split(/\s+/));
const TITLE = /^(?:(?:선임|전문|수석|사진|취재|대)?기자(?!회견|간담|실|단|증|협회|클럽|상).*|(?:정치|사회|경제|편집|보도|취재)?(?:부장|차장|국장)|논설위원|특파원|앵커|반장)(?:님|들|과|와|등)?$/i;
const OTHER_TITLE = /^(의원|시장|대표|구청장|위원장|장관|차관|교수|지사|도지사|보좌관|비서관|실장|총장|회장|이사장|변호사|대변인|시의원|구의원|도의원|후보)(님|과|와|등)?$/;
const DEPT = /^(정치|사회|경제|문화|국제|산업|전국|편집|보도|사진)(부|팀|국)$/;
const GROUP = /^꾸미(?!기|는|고|며|어)/;

// 기자회견(장)은 기자를 만난 일정이 아니다.
export const isPressText = (s) => /기자(?!\s*회견|실)|꾸미(?!기|는|고|며|어)/.test(s);

const isName = (w) => NAME.test(w) && !NOT_NAME.has(w) && !/[부회시군역집당점팀와과를의는에]$/.test(w);
const nameIn = (w) => {
  if (isName(w)) return w;
  const cut = w.replace(/(이랑|님|과|와|랑|등|외)$/, '');
  return cut !== w && cut.length >= 3 && isName(cut) ? cut : null;
};

function outletOf(word) {
  const w = word.toUpperCase();
  return ALIAS.get(w) ?? (GENERIC.test(w) ? word : null);
}

function classify(word) {
  if (/^[^가-힣A-Za-z0-9]$/.test(word)) return [{ type: word }];
  const outlet = outletOf(word);
  if (outlet) return [{ type: 'outlet', value: outlet, weak: WEAK.test(word) }];
  if (GROUP.test(word)) return [{ type: 'group' }];
  if (TITLE.test(word)) return [{ type: 'title' }];
  if (DEPT.test(word)) return [{ type: 'dept' }];
  if (OTHER_TITLE.test(word)) return [{ type: 'other' }];
  // '홍길동기자', '조선홍길동'처럼 붙여 쓴 말
  const tail = word.match(/^(.{2,}?)((?:선임|전문)?기자.*|꾸미.*)$/);
  if (tail && (TITLE.test(tail[2]) || GROUP.test(tail[2]))) return [...classify(tail[1]), ...classify(tail[2])];
  const name = nameIn(word);
  if (name) return [{ type: 'name', value: name }];
  const alias = BY_LENGTH.find((a) => word.toUpperCase().startsWith(a));
  const rest = alias && nameIn(word.slice(alias.length));
  if (rest?.length >= 3) return [{ type: 'outlet', value: ALIAS.get(alias) }, { type: 'name', value: rest }];
  return [{ type: 'word', value: word }];
}

function parseLine(line) {
  const t = (line.replace(/[ㆍ・‧•]/g, '·').replace(/[[{（]/g, '(').replace(/[\]}）]/g, ')').match(/[가-힣A-Za-z0-9]+|[(),·/:;&+]/g) ?? []).flatMap(classify);
  const type = (i) => t[i]?.type;
  const found = [];
  let previous = null; // 바로 앞에 나온 이름
  let holder = null; // '조선일보(홍길동, 김철수)'의 조선일보
  let inGroup = false; // '꾸미: 홍길동, 김철수'
  for (let i = 0; i < t.length; i++) {
    if (type(i) === '(') {
      holder = type(i - 1) === 'outlet' ? t[i - 1].value : null;
      if (type(i - 1) === 'group') inGroup = true;
    } else if (type(i) === ')') { holder = null; inGroup = false; } else if (type(i) === 'group') {
      inGroup = type(i + 1) === ':' || type(i + 1) === 'name';
    } else if (type(i) === 'word' || type(i) === 'other') inGroup = false;
    if (type(i) !== 'name') continue;

    const name = t[i].value;
    let next = i + 1;
    if (type(next) === 'dept') next++;
    const titled = type(next) === 'title' || (type(next) === 'group' && name.length >= 3);
    let after = titled ? next + 1 : next;
    let outlet = null;
    if (type(after) === '(' && type(after + 1) === 'outlet' && [')', 'dept', ',', '/', 'title'].includes(type(after + 2))) outlet = t[after + 1].value;
    let before = i - 1;
    if (type(before) === 'dept') before--;
    if (!outlet && type(before) === 'outlet') outlet = t[before].value;
    if (!outlet && holder) outlet = holder;
    if (!outlet && type(i + 1) === 'outlet' && ['title', 'dept'].includes(type(i + 2))) outlet = t[i + 1].value;
    // '조선일보 홍길동·김철수 기자'는 둘 다 조선일보. 쉼표로 나뉘면 단정하지 않는다.
    const joined = previous && (previous.at === i - 1 || (previous.at === i - 2 && type(i - 1) === '·'));
    if (!outlet && joined) outlet = previous.outlet;

    const weak = type(before) === 'outlet' && t[before].weak && !titled
      && ((t[before].value === '서울신문' && /[동로길구]$/.test(name)) || (type(i + 1) === 'word' && !AFTER_NAME.test(t[i + 1].value)));
    const rejected = type(i + 1) === 'other' || weak;
    const alone = type(i - 1) === 'outlet' && [undefined, ',', '/', '('].includes(type(i + 1)); // '- 경향 이현'
    const sure = titled || (name.length >= 3 && (outlet || inGroup)) || (outlet && (type(after) === '(' || alone));
    const entry = { name, outlet, sure: Boolean(sure) && !rejected, rejected, titled, at: i };
    found.push(entry);
    previous = entry;
  }
  // '홍길동, 김철수 기자'처럼 마지막에만 직함을 쓴 경우
  for (let k = found.length - 2; k >= 0; k--) {
    const [a, b] = [found[k], found[k + 1]];
    const listed = b.at - a.at === 1 || (b.at - a.at === 2 && [',', '·', '/', '&', '+'].includes(type(a.at + 1)));
    if (!a.sure && !a.rejected && a.name.length >= 3 && b.titled && listed) Object.assign(a, { sure: true, titled: true });
  }
  return found.filter((f) => f.sure).map(({ name, outlet }) => ({ name, outlet }));
}

export function reportersIn(record) {
  const byName = new Map();
  for (const line of `${record.content}\n${record.note}`.split('\n')) {
    for (const r of parseLine(line)) if (!byName.get(r.name)?.outlet) byName.set(r.name, r);
  }
  return [...byName.values()];
}

const STAFF = /^(?:수석|선임|정무|정책|지역)?(보좌관|비서관|비서|선임|팀장|실장|국장|과장|대리|처장|특보|보좌역|사무국장|본부장|위원장|부위원장|의원|대표|교수|변호사|대변인)(?:님)?(?:이|가|과|와|도|은|는|만)?$/;

// '*홍길동 보좌관 배석', '배석: 홍길동 보좌관, 김철수'
export function attendeesIn(record, reporters = []) {
  const out = new Set();
  const lines = `${record.content}\n${record.note}`.split('\n');
  let listing = false; // '배석자' 제목 아래의 목록
  for (const line of lines) {
    const heading = /^[^가-힣]*배석자?\s*:?\s*$/.test(line);
    if (!heading && !line.trim()) listing = false;
    if (heading) listing = true;
    if (heading || (!listing && !line.includes('배석'))) continue;
    const after = line.match(/배석자?\s*:\s*(.+)$/)?.[1];
    const text = after ?? (listing ? line : line.slice(0, line.indexOf('배석')));
    const words = text.match(/[가-힣A-Za-z0-9]+/g) ?? [];
    words.forEach((w, i) => {
      const joined = w.match(/^([가-힣]{2,4})(보좌관|비서관|비서|팀장|실장|국장)(?:님)?(?:이|가|과|와)?$/);
      const name = joined && isName(joined[1]) ? joined[1] : nameIn(w);
      const title = joined?.[2] ?? words[i + 1]?.match(STAFF)?.[1];
      if (!name || (name.length < 3 && !title) || reporters.some((r) => r.name === name)) return;
      out.add([name, title].filter(Boolean).join(' '));
    });
  }
  return [...out];
}

export const withReporters = (records) => records.map((r) => {
  const reporters = reportersIn(r);
  return { ...r, reporters, attendees: attendeesIn(r, reporters) };
});

// 취소된 일정은 만난 것이 아니므로 뺀다.
export const pressEvents = (records) => withReporters(records
  .filter((r) => r.status !== '취소' && isPressText(`${r.content}\n${r.note}`)));
