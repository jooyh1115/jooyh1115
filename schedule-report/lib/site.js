import { extract, fieldOf, textOf } from './extract.js';

// 옛 게시판은 링크를 여는 것만으로 글이 지워지기도 한다. 보기용이 분명한 링크만 연다.
const UNSAFE = /del|remove|drop|write|insert|add|new|modi|edit|update|save|proc|exec|_ok|logout|signout|cancel|move|copy|삭제|수정|등록|쓰기|추가|저장|로그아웃|취소/i;
const SCHEDULE = /schedule|calendar|sched|diary|plan|일정|달력|캘린더/i;
const DETAIL = /view|read|detail|show|wr_id=\d/i;
const YEAR = /^(y|yy|yyyy|year|sch_?year|s_?year|cal_?year)$/i;
const MONTH = /^(m|mm|month|sch_?month|s_?month|cal_?month)$/i;
const MAX_DETAILS = 3000;

function linksOf(page, base) {
  const seen = new Map();
  for (const a of page.dom.querySelectorAll('a[href]')) {
    const raw = a.getAttribute('href').replaceAll('&amp;', '&').trim();
    if (!raw || /^(#|javascript:|tel:|mailto:|sms:)/i.test(raw)) continue;
    let url;
    try { url = new URL(raw, page.url); } catch { continue; }
    url.hash = '';
    const text = textOf(a);
    if (url.hostname !== base.hostname || UNSAFE.test(url.pathname + url.search) || (text.length <= 10 && UNSAFE.test(text))) continue;
    if (!seen.has(url.href)) seen.set(url.href, { url, text });
  }
  return [...seen.values()];
}

const isSchedule = ({ url, text }) => SCHEDULE.test(url.pathname + url.search) || (text.length <= 12 && SCHEDULE.test(text));
const isDetail = ({ url }) => DETAIL.test(url.pathname + url.search);

export function monthsBetween(from, to) {
  const out = [];
  let [y, m] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  while (y < ty || (y === ty && m <= tm)) {
    out.push([y, m]);
    if (++m > 12) { m = 1; y++; }
  }
  return out;
}

// 달력의 이전·다음 달 링크를 본떠 원하는 달의 주소를 만든다.
export function monthUrl(links, year, month) {
  for (const { url } of links) {
    const keys = [...url.searchParams.keys()];
    const y = keys.find((k) => YEAR.test(k) && /^\d{4}$/.test(url.searchParams.get(k)));
    const m = keys.find((k) => MONTH.test(k) && /^\d{1,2}$/.test(url.searchParams.get(k)));
    const mm = String(month).padStart(2, '0');
    const out = new URL(url);
    if (y && m) {
      out.searchParams.set(y, year);
      out.searchParams.set(m, url.searchParams.get(m).length === 2 ? mm : month);
      return out;
    }
    const ym = keys.find((k) => /^(19|20)\d\d-?(0[1-9]|1[0-2])(-?\d\d)?$/.test(url.searchParams.get(k)));
    if (ym) {
      const old = url.searchParams.get(ym);
      const dash = old.includes('-') ? '-' : '';
      out.searchParams.set(ym, `${year}${dash}${mm}${old.replaceAll('-', '').length === 8 ? `${dash}01` : ''}`);
      return out;
    }
  }
  return null;
}

export function dayOf(text, year) {
  const full = text.match(/((?:19|20)\d\d)\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})/);
  const short = !full && text.match(/(\d{1,2})\s*[-./월]\s*(\d{1,2})/);
  const [y, m, d] = full ? full.slice(1) : short && year ? [year, short[1], short[2]] : [];
  return y ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : '';
}

async function pool(items, size, fn) {
  const queue = [...items];
  await Promise.all(Array.from({ length: size }, async () => { while (queue.length) await fn(queue.shift()); }));
}

export async function collect(client, home, { from, to, progress = () => {} }) {
  const base = client.base;
  const start = [home];
  const menu = linksOf(home, base).filter((l) => isSchedule(l) && !isDetail(l)).slice(0, 5);
  for (const { url } of menu) start.push(await client.request(url, { referer: home.url }));

  const pages = new Map(start.map((p) => [p.url.href, { page: p }]));
  let monthly = false;
  for (const p of start) {
    const nav = linksOf(p, base).filter((l) => !isDetail(l) && (l.url.pathname === p.url.pathname || isSchedule(l)));
    if (!monthUrl(nav, 2000, 1)) continue;
    monthly = true;
    await pool(monthsBetween(from, to), 3, async ([y, m]) => {
      const url = monthUrl(nav, y, m);
      const page = await client.request(url, { referer: p.url });
      pages.set(page.url.href, { page, year: y });
    });
    break;
  }

  const records = [];
  const details = new Map();
  for (const { page, year } of pages.values()) {
    for (const r of extract(page.dom)) records.push({ ...r, day: dayOf(r.date, year) });
    for (const l of linksOf(page, base)) if (isDetail(l) && isSchedule(l)) details.set(l.url.href, { ...l, year });
  }
  // 목록에 장소·비고가 없을 수 있어 상세 화면을 우선한다.
  const list = [...details.values()];
  const found = [];
  let done = 0;
  await pool(list.slice(0, MAX_DETAILS), 4, async ({ url, year }) => {
    const page = await client.request(url, { referer: home.url });
    for (const r of extract(page.dom)) found.push({ ...r, day: dayOf(r.date, year) });
    progress(++done, Math.min(list.length, MAX_DETAILS));
  });
  const all = found.length ? found : records;
  const unique = [...new Map(all.map((r) => [JSON.stringify(r), r])).values()]
    .filter((r) => !r.day || (r.day >= from && r.day <= to))
    .sort((a, b) => (a.day || '9999').localeCompare(b.day || '9999') || a.date.localeCompare(b.date));
  return { records: unique, recognized: all.length > 0, monthly, truncated: list.length > MAX_DETAILS };
}

const PLAIN = /^(일정|일정표|일정관리|일정보기|전체일정|달력|월간|주간|일간|이전|다음|이전달|다음달|오늘|목록|검색|보기|홈|메뉴|[일월화수목금토])$/;
const hide = (s) => s.replace(/[가-힣ㄱ-ㆎ一-鿿]/g, '가').replace(/\d/g, '0');
const hideText = (s) => (PLAIN.test(s.trim()) || fieldOf(s) ? s : hide(s).replace(/[a-z]/gi, 'a'));
const hideUrl = (s) => hide(s.replace(/%[0-9a-f]{2}/gi, '%'));

// 화면의 뼈대만 남기고 글자는 '가', 숫자는 '0'으로 가린다.
export function outline(node) {
  if (node.nodeType === 3) return hideText(node.text);
  if (node.nodeType !== 1) return '';
  const tag = node.rawTagName;
  const inner = tag?.toLowerCase() === 'script' || tag?.toLowerCase() === 'style'
    ? (tag.toLowerCase() === 'script' ? hide(node.innerHTML) : '')
    : node.childNodes.map(outline).join('');
  if (!tag) return inner;
  const attrs = Object.entries(node.attributes)
    .filter(([k]) => /^(id|class|name|type|method|action|href|src|onclick|onsubmit|colspan|rowspan)$/i.test(k))
    .map(([k, v]) => ` ${k}="${hideUrl(v).replaceAll('"', "'")}"`).join('');
  return `<${tag}${attrs}>${inner}</${tag}>`;
}

export async function structure(client, home) {
  const pages = [home];
  const menu = linksOf(home, client.base).filter((l) => isSchedule(l) && !isDetail(l)).slice(0, 4);
  for (const { url } of menu) pages.push(await client.request(url, { referer: home.url }));
  const detail = pages.flatMap((p) => linksOf(p, client.base)).find((l) => isDetail(l) && isSchedule(l));
  if (detail) pages.push(await client.request(detail.url, { referer: home.url }));
  return pages.map((p) => `===== ${hideUrl(p.url.pathname + p.url.search)} (${p.charset})\n${outline(p.dom)}`).join('\n\n');
}
