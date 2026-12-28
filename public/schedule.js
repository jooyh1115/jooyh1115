// 방송사 편성표 해석. 서버는 원문만 받아 오고, 해석은 PC판과 앱이 이 파일을 함께 쓴다.
const DAY = 86_400_000;
const min = (hhmm) => { const [, h, m] = hhmm.match(/^(\d\d):?(\d\d)/); return h * 60 + Number(m); };
const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", nbsp: ' ' };
const plain = (html) => html.replace(/<[^>]*>/g, ' ')
  .replace(/&(?:#(\d+)|(\w+));/g, (m, code, name) => (code ? String.fromCodePoint(code) : ENTITIES[name] ?? m)).replace(/\s+/g, ' ').trim();
const all = (text, re, make = (m) => ({ start: m[1], title: plain(m[2]) })) => [...text.matchAll(re)].map(make);
export const kstDate = (t) => new Date(t + 9 * 3_600_000).toISOString().slice(0, 10).replaceAll('-', '');
export const kstStart = (ymd) => Date.parse(`${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6)}T00:00:00+09:00`);
const weekday = (ymd) => new Date(kstStart(ymd) + DAY / 2).getUTCDay();

// 각 함수는 [{ title, start: 'HH:MM', end?, date?, bora? }]를 돌려준다. bora는 보이는 라디오 편성. 시각은 25:00처럼 자정을 넘길 수 있다.
export const parsers = {
  kbs: (text, key) => (JSON.parse(text).find((c) => c.channel_code === key)?.schedules ?? [])
    .filter((p) => (p.double_programming_type_code ?? '1') === '1')
    .map((p) => ({ title: p.program_title, start: p.service_start_time, end: p.service_end_time, date: p.service_date, bora: p.radio_open_studio_yn === 'Y' })),
  mbc: (text, key, ymd) => JSON.parse(text)
    .filter((p) => p.Channel === key && p.LiveDays === '일월화수목금토'[weekday(ymd)])
    .map((p) => ({ title: p.ProgramTitle, start: p.StartTime, end: p.EndTime })),
  sbs: (text) => JSON.parse(text).map((p) => ({ title: p.title, start: p.start_time, end: p.end_time, bora: p.is_bora === 'Y' })),
  sbsonair(text) {
    const { title, starttime, endtime } = JSON.parse(text).onair?.info ?? {};
    return title && starttime ? [{ title, start: starttime, end: endtime }] : [];
  },
  cbs: (text, key, ymd) => {
    const day = text.split(/<div class="swiper-slide[^"]*" data-fulldate="/).find((s) => s.startsWith(`${ymd}">`) && s.includes('class="time"'));
    return all(day ?? '', /class="time">([\d:]+)<\/div>[\s\S]*?class="program">([\s\S]*?)<\/div>/g, (m) => ({ start: m[1], title: plain(m[2].split('<div')[0]) }));
  },
  ytn: (text) => all(text, /class="time">([\d:]{5}) -<\/div>\s*<div class="name">([\s\S]*?)<\/div>/g),
  ebs: (text) => all(text, /<span>(\d\d:\d\d)<\/span>[\s\S]*?<strong>([\s\S]*?)<\/strong>/g),
  gugak: (text) => all(text, /class="t-range">(\d\d:\d\d) ~ (\d\d:\d\d)<\/span>([\s\S]*?)(?=class="t-range"|$)/g, (m) => ({ start: m[1], end: m[2], title: plain(m[3].match(GUGAK)?.[1] ?? '') })),
  tbn: (text, key, ymd) => {
    const area = text.split('class="tts">').find((s) => s.startsWith(key)) ?? '';
    const [week, end] = area.split('class="weekend"');
    return all([0, 6].includes(weekday(ymd)) ? end ?? '' : week, /<strong>([\d:]{5})<\/strong><span>([\s\S]*?)<\/span>/g);
  },
};
const GUGAK = /class="sch-name">([\s\S]*?)<\/div>/;

const tidy = (title) => title.replace(/\s*제작협찬$/, '').replace(/\s*\(?\d부\)?|\(\d\d:\d\d\)/g, '').replace(/\s+/g, ' ').trim().replace(/^정파\d*$/, '방송 쉬는 시간');

/** 여러 날의 편성을 이어 붙인다. 짧은 안내 방송은 빼고 1부·2부로 나뉜 프로그램은 합친다. */
export function buildTimeline(days) {
  const items = [];
  for (const { ymd, list } of days) {
    for (const p of list) {
      const base = kstStart(p.date ?? ymd);
      const start = base + min(p.start) * 60_000;
      let end = p.end ? base + min(p.end) * 60_000 : null;
      if (end !== null && end <= start) end += DAY;
      if (p.title) items.push({ title: tidy(p.title), start, end, bora: p.bora });
    }
  }
  items.sort((a, b) => a.start - b.start);
  const out = [];
  items.forEach((p, i) => {
    const next = items.slice(i + 1).find((n) => n.start > p.start);
    const end = Math.min(p.end ?? Infinity, next?.start ?? Infinity);
    if (end - p.start <= 3 * 60_000) return;
    const prev = out.at(-1);
    if (prev && prev.start === p.start) return;
    if (prev && p.start - prev.end <= 5 * 60_000) {
      if (prev.title === p.title) { prev.end = end; prev.bora ||= p.bora; return; }
      prev.end = p.start; // 짧은 안내 방송 자리는 앞 프로그램에 붙인다
    }
    out.push({ title: p.title, start: p.start, end, bora: p.bora });
  });
  return out;
}

/** 보이는 라디오 편성이 따로 있는 방송사(MBC)는 겹치는 프로그램에 표시한다. boraFrom은 영상이 시작되는 때. */
export function markBora(timeline, windows) {
  return timeline.map((p) => {
    const w = windows.find((x) => Math.min(x.end, p.end) - Math.max(x.start, p.start) >= 10 * 60_000);
    return w ? { ...p, bora: true, boraFrom: Math.max(w.start, p.start) } : { ...p, bora: false };
  });
}
export const mbcBora = (text, key) => JSON.parse(text).filter((p) => p.Channel === key).map((p) => {
  const base = kstStart(p.BroadDate.replaceAll('-', ''));
  return { start: base + min(p.StartTime) * 60_000, end: base + min(p.EndTime) * 60_000 };
});

export function nowNext(timeline, t) {
  const i = timeline.findIndex((p) => p.start <= t && t < p.end);
  if (i < 0) return null;
  const now = timeline[i];
  const next = timeline[i + 1];
  return { now, next: next && next.start - now.end <= 5 * 60_000 ? next : null };
}

/** 새벽에는 어제 편성표가, 다음 프로그램과 다음 보이는 라디오를 알려면 내일 편성표가 있어야 한다. */
export function daysFor(t) {
  const hour = new Date(t + 9 * 3_600_000).getUTCHours();
  return [...(hour < 6 ? [kstDate(t - DAY)] : []), kstDate(t), kstDate(t + DAY)];
}
