// 뉴스 스크랩 앱 서버 (Cloudflare Worker)
// - GET /            → 폰 화면(HTML)
// - GET /api/section → 섹션 기사 목록(JSON)
//   ?mode=all|popular  &q=키워드1,키워드2  &sid=100(네이버 섹션, 선택)
// 환경변수: NAVER_ID, NAVER_SECRET (필수), APP_PASSWORD (선택)

const UA =
  "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36";
// 네이버 검색은 폰으로 접속하면 모바일 사이트로 넘기므로 PC 브라우저로 접속한다
const UA_PC =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

const OID_PRESS = {
  "001": "연합뉴스", "002": "프레시안", "003": "뉴시스", "005": "국민일보",
  "008": "머니투데이", "009": "매일경제", "011": "서울경제", "014": "파이낸셜뉴스",
  "015": "한국경제", "016": "헤럴드경제", "018": "이데일리", "020": "동아일보",
  "021": "문화일보", "022": "세계일보", "023": "조선일보", "025": "중앙일보",
  "028": "한겨레", "029": "디지털타임스", "030": "전자신문", "031": "아이뉴스24",
  "032": "경향신문", "033": "주간경향", "037": "주간동아", "047": "오마이뉴스",
  "052": "YTN", "055": "SBS", "056": "KBS", "057": "MBN", "079": "노컷뉴스",
  "081": "서울신문", "082": "부산일보", "087": "강원일보", "088": "매일신문",
  "092": "지디넷코리아", "119": "데일리안", "123": "조세일보", "138": "디지털데일리",
  "214": "MBC", "215": "한국경제TV", "243": "이코노미스트", "277": "아시아경제",
  "293": "블로터", "308": "시사IN", "366": "조선비즈", "374": "SBS Biz",
  "417": "머니S", "421": "뉴스1", "422": "연합뉴스TV", "437": "JTBC",
  "448": "TV조선", "449": "채널A", "469": "한국일보", "629": "더팩트",
  "648": "비즈워치", "660": "KBC광주방송",
};

const DOMAIN_PRESS = {
  "newsis.com": "뉴시스", "yna.co.kr": "연합뉴스", "news1.kr": "뉴스1",
  "newspim.com": "뉴스핌", "aptn.co.kr": "아파트관리신문", "kyeonggi.com": "경기일보",
  "kgnews.co.kr": "경기신문", "joongboo.com": "중부일보", "kihoilbo.co.kr": "기호일보",
  "incheonilbo.com": "인천일보", "suwonilbo.kr": "수원일보", "ggilbo.com": "경기매일",
  "kyeongin.com": "경인일보", "ajunews.com": "아주경제", "edaily.co.kr": "이데일리",
  "mt.co.kr": "머니투데이", "mk.co.kr": "매일경제", "hankyung.com": "한국경제",
  "chosun.com": "조선일보", "joongang.co.kr": "중앙일보", "donga.com": "동아일보",
  "hani.co.kr": "한겨레", "khan.co.kr": "경향신문", "hankookilbo.com": "한국일보",
  "seoul.co.kr": "서울신문", "segye.com": "세계일보", "munhwa.com": "문화일보",
  "kmib.co.kr": "국민일보", "asiae.co.kr": "아시아경제", "fnnews.com": "파이낸셜뉴스",
  "heraldcorp.com": "헤럴드경제", "sedaily.com": "서울경제", "dailian.co.kr": "데일리안",
  "nocutnews.co.kr": "노컷뉴스", "ohmynews.com": "오마이뉴스", "pressian.com": "프레시안",
  "ytn.co.kr": "YTN", "kbs.co.kr": "KBS", "imbc.com": "MBC", "sbs.co.kr": "SBS",
  "jtbc.co.kr": "JTBC", "tvchosun.com": "TV조선", "ichannela.com": "채널A",
  "mbn.co.kr": "MBN", "breaknews.com": "브레이크뉴스", "newstomato.com": "뉴스토마토",
  "polinews.co.kr": "폴리뉴스", "sisajournal.com": "시사저널", "etnews.com": "전자신문",
  "inews24.com": "아이뉴스24", "tf.co.kr": "더팩트", "nspna.com": "NSP통신",
  "gukjenews.com": "국제뉴스", "newscj.com": "천지일보", "ekn.kr": "에너지경제",
  "wikitree.co.kr": "위키트리", "christiantoday.co.kr": "크리스천투데이",
  "kidok.com": "기독신문", "newsmin.co.kr": "뉴스민", "nocutnews.com": "노컷뉴스", "naeil.com": "내일신문",
  "kpinews.kr": "KPI뉴스", "dt.co.kr": "디지털타임스", "bizwatch.co.kr": "비즈워치",
  "thebell.co.kr": "더벨", "sisain.co.kr": "시사IN", "mediatoday.co.kr": "미디어오늘",
};

// ───────── 유틸 ─────────
const decodeEntities = (s) =>
  (s || "")
    .replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

const NAVER_RE = /naver\.com\/(?:mnews\/)?article\/(\d{3})\/(\d{10})/;

export function naverKey(url) {
  const m = NAVER_RE.exec(url || "");
  return m ? `${m[1]}/${m[2]}` : null;
}
const naverUrl = (key) => `https://n.news.naver.com/mnews/article/${key}`;

// 표에 있는 언론사면 이름, 없으면 null
export function knownPress(url) {
  const k = naverKey(url);
  if (k) return OID_PRESS[k.slice(0, 3)] || null;
  let host = "";
  try { host = new URL(url).hostname.toLowerCase().replace(/^www\./, ""); } catch { return null; }
  for (const [d, name] of Object.entries(DOMAIN_PRESS)) {
    if (host === d || host.endsWith("." + d)) return name;
  }
  return null;
}
const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return null; } };
export function pressFromUrl(url) {
  return knownPress(url) || (naverKey(url) ? null : hostOf(url));
}

// 붙여넣은 링크의 언론사명·제목 알아내기 (og:site_name, og:title)
async function pageMeta(url) {
  const known = knownPress(url);
  let press = known, title = "", desc = "", finalUrl = url;
  try {
    const r = await fetch(url, {
      headers: { "User-Agent": UA, "Accept-Language": "ko-KR" },
      redirect: "follow",
      signal: AbortSignal.timeout(6000),
    });
    if (r.url) finalUrl = r.url;
    const buf = await r.arrayBuffer();
    let html = new TextDecoder("utf-8").decode(buf);
    const cs = (/charset=["']?([\w-]+)/i.exec(r.headers.get("content-type") || "") ||
      /<meta[^>]+charset=["']?([\w-]+)/i.exec(html.slice(0, 3000)) || [])[1];
    if (cs && !/utf-?8/i.test(cs)) { try { html = new TextDecoder(cs.toLowerCase()).decode(buf); } catch {} }
    const meta = (prop) => {
      const re1 = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']*)["']`, "i");
      const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${prop}["']`, "i");
      return decodeEntities((re1.exec(html) || re2.exec(html) || [])[1] || "");
    };
    const site = meta("og:site_name");
    if (!press && site && !site.includes("\uFFFD")) press = site.split(/[|\-–]/)[0].trim();
    const t = meta("og:title");
    if (t && !t.includes("\uFFFD")) title = t;
    const d = meta("og:description") || meta("description");
    if (d && !d.includes("\uFFFD")) desc = d;
  } catch (e) { /* 실패하면 도메인으로 */ }
  return { url, finalUrl, press: press || hostOf(finalUrl), title, desc };
}

// 어제 0시(한국시간) 타임스탬프
export function sinceYesterdayKST(now = Date.now()) {
  const kst = new Date(now + 9 * 3600e3);
  const midnightTodayKstUtc =
    Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate()) - 9 * 3600e3;
  return midnightTodayKstUtc - 24 * 3600e3;
}

function bigrams(s) {
  const t = s.replace(/[^\p{L}\p{N}]/gu, "");
  const set = new Set();
  for (let i = 0; i < t.length - 1; i++) set.add(t.slice(i, i + 2));
  return set;
}
export function similarity(a, b) {
  const A = bigrams(a), B = bigrams(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / Math.min(A.size, B.size);
}

// ───────── 수집기 ─────────
async function naverSearch(env, query, sort, start = 1, display = 100) {
  // 2026년 7월 이후 새로 받은 키는 NAVER API HUB(네이버 클라우드), 그 전에 받은 키는 개발자센터 방식
  const params = { query, display: String(display), start: String(start), sort };
  const hub = new URL("https://naverapihub.apigw.ntruss.com/search/v1/news");
  const old = new URL("https://openapi.naver.com/v1/search/news.json");
  for (const [k, v] of Object.entries(params)) { hub.searchParams.set(k, v); old.searchParams.set(k, v); }
  const tryHub = () => fetch(hub, { headers: { "X-NCP-APIGW-API-KEY-ID": env.NAVER_ID, "X-NCP-APIGW-API-KEY": env.NAVER_SECRET } });
  const tryOld = () => fetch(old, { headers: { "X-Naver-Client-Id": env.NAVER_ID, "X-Naver-Client-Secret": env.NAVER_SECRET } });
  const first = env.NAVER_API === "old" ? tryOld : tryHub;
  const second = env.NAVER_API === "old" ? tryHub : tryOld;
  let r = await first();
  if (r.status === 401 || r.status === 403) r = await second();
  if (!r.ok) throw new Error(`네이버 검색 API 오류 ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const j = await r.json();
  return (j.items || []).map((it) => {
    const key = naverKey(it.link);
    const url = key ? naverUrl(key) : it.originallink || it.link;
    return {
      key: key || url,
      title: decodeEntities(it.title),
      desc: decodeEntities(it.description),
      url,
      origin: it.originallink || "",
      naver: !!key,
      press: pressFromUrl(url) || pressFromUrl(it.originallink),
      time: Date.parse(it.pubDate) || 0,
      query,
    };
  });
}

// 기간 내 기사 전부 (최신순으로 넘기다가 기간 밖이면 멈춤) — 네이버 API 키가 있을 때
async function searchAllSince(env, query, since, maxItems = 1000) {
  const out = [];
  for (let start = 1; start <= 1000 && out.length < maxItems; start += 100) {
    const page = await naverSearch(env, query, "date", start);
    for (const it of page) if (it.time >= since) out.push(it);
    if (page.length < 100 || page[page.length - 1].time < since) break;
  }
  return out;
}

// ───────── 구글 뉴스 (키 없이) ─────────
const hasKeys = (env) => !!(env.NAVER_ID && env.NAVER_SECRET);
const ymdKST = (t) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10);

export function parseRss(xml) {
  const items = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const b = m[1];
    const tag = (t) => {
      const x = new RegExp(`<${t}[^>]*>([\\s\\S]*?)<\\/${t}>`).exec(b);
      return x ? x[1].replace(/^<!\[CDATA\[/, "").replace(/\]\]>$/, "") : "";
    };
    const source = decodeEntities(tag("source"));
    const srcUrl = (/<source url="([^"]+)"/.exec(b) || [])[1] || "";
    let title = decodeEntities(tag("title"));
    if (source && title.endsWith(" - " + source)) title = title.slice(0, -(source.length + 3));
    else { const i = title.lastIndexOf(" - "); if (i > 0 && title.length - i < 25) title = title.slice(0, i); }
    const link = decodeEntities(tag("link")).trim();
    if (!link || !title) continue;
    const descHtml = tag("description").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
    const li = (descHtml.match(/<li>/g) || []).length;
    items.push({
      key: link, title, desc: "", url: link, origin: "", naver: false, google: true,
      press: source || hostOf(srcUrl), time: Date.parse(tag("pubDate")) || 0,
      related: li > 1 ? li - 1 : 0,
    });
  }
  return items;
}

async function googleFetch(path) {
  const sep = path.includes("?") ? "&" : "?";
  const r = await fetch(`https://news.google.com/rss/${path}${sep}hl=ko&gl=KR&ceid=KR:ko`, {
    headers: { "User-Agent": UA, "Accept-Language": "ko-KR" },
  });
  if (!r.ok) throw new Error(`구글 뉴스 검색 오류 ${r.status}`);
  return parseRss(await r.text());
}
const googleSearch = (q, extra = "") => googleFetch(`search?q=${encodeURIComponent((q + " " + extra).trim())}`);

// 기준 시각부터 지금까지: 하루씩 나눠 검색(구글은 한 번에 100건까지라서)
async function googleAllSince(query, since) {
  const shift = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 24 * 3600e3).toISOString().slice(0, 10);
  const days = [];
  for (let d = ymdKST(since); d <= ymdKST(Date.now()) && days.length < 9; d = shift(d, 1)) days.push(d);
  const jobs = days.map((d) => googleSearch(query, `after:${shift(d, -1)} before:${shift(d, 1)}`).catch(() => []));
  return (await Promise.all(jobs)).flat().filter((it) => it.time >= since);
}

// 제목으로 네이버 뉴스 검색 → 같은 기사의 네이버 링크(없으면 원문 링크)
const PRESS_OID = Object.fromEntries(Object.entries(OID_PRESS).map(([k, v]) => [v, k]));
const PRESS_ALIAS = { "Chosunbiz": "조선비즈" };
// 구글이 주는 이름("KBS 뉴스")을 표의 이름("KBS")으로 맞춘다
const pressName = (p) => PRESS_ALIAS[p] || (PRESS_OID[p] ? p : (p || "").replace(/ 뉴스$/, ""));

async function naverSearchHtml(title) {
  if (!title) return "";
  try {
    const q = title.replace(/["“”]/g, " ").replace(/\s+/g, " ").trim();
    const r = await fetch(`https://search.naver.com/search.naver?where=news&query=${encodeURIComponent(q)}`, {
      headers: { "User-Agent": UA_PC, "Accept-Language": "ko-KR,ko;q=0.9", Referer: "https://www.naver.com/" },
      signal: AbortSignal.timeout(8000),
    });
    return r.ok ? await r.text() : "";
  } catch { return ""; }
}

// 같은 기사 주소인지 비교하기 위한 모양 (http/https, www, m, 꼬리표 차이는 무시)
function sameUrlKey(u) {
  try {
    const x = new URL(u);
    const q = [...x.searchParams].filter(([k]) => !/^(utm_|sid$|ref$|from$)/i.test(k)).map(([k, v]) => `${k}=${v}`).sort().join("&");
    return x.hostname.replace(/^(www|m)\./, "") + x.pathname.replace(/\/+$/, "") + (q ? "?" + q : "");
  } catch { return u || ""; }
}

// 검색 결과 HTML → [{ href: 원문 주소, text: 제목, naver: "oid/aid" 또는 null }]
// 일반 결과:      [언론사] [네이버뉴스] [Keep] [제목]  → 네이버 링크가 제목 앞에 있다
// 관련뉴스 묶음:  [제목] [네이버뉴스] [제목] [네이버뉴스] → 네이버 링크가 제목 뒤에 있다
export function parseNaverResults(html) {
  const links = [];
  for (const m of html.matchAll(/<a\b[^>]*href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
    const href = decodeEntities(m[1]), text = decodeEntities(m[2]).replace(/새 창 열림$/, "").trim();
    const key = naverKey(href);
    const type = key ? (text.length >= 6 ? "title" : "naver")
      : /^https?:\/\/keep\.naver\.com/.test(href) ? "keep"
      : /^https?:\/\/[^/]*naver\.com/.test(href) ? "other" : "title";
    links.push({ type, href, text, key });
  }
  const out = [];
  links.forEach((l, i) => {
    if (l.type !== "title" || l.text.length < 6) return;
    const near = links[i - 1]?.type === "keep" ? links[i - 2] : links[i + 1];
    let naver = l.key || (near?.type === "naver" ? near.key : null);
    // 원문 언론사와 네이버 링크의 언론사가 다르면 짝을 잘못 지은 것
    const a = l.key ? null : knownPress(l.href), b = naver && OID_PRESS[naver.slice(0, 3)];
    if (a && b && a !== b) naver = null;
    out.push({ href: l.href, text: l.text, naver });
  });
  return out;
}

// origin(원문 주소)을 알면 주소로, 모르면 제목과 언론사로 같은 기사를 찾는다
export function pickNaverLink(html, title, press, origin) {
  const rows = parseNaverResults(html || "");
  const name = pressName(press), want = PRESS_OID[name];
  if (origin) {
    const ok = sameUrlKey(origin);
    const hit = rows.find((r) => r.naver && sameUrlKey(r.href) === ok);
    if (hit) return naverUrl(hit.naver);
  }
  let best = null;
  for (const r of rows) {
    const sim = similarity(r.text, title || "");
    if (sim < (origin ? 0.9 : 0.8)) continue;
    // 다른 언론사의 비슷한 기사는 쓰지 않는다
    const oidOk = r.naver && want && r.naver.slice(0, 3) === want;
    const hostPress = naverKey(r.href) ? null : knownPress(r.href);
    const hrefOk = !naverKey(r.href) && (hostPress ? hostPress === name : !want);
    if (!oidOk && !hrefOk) continue;
    if (!best || sim > best.sim) best = { sim, url: oidOk || r.naver ? naverUrl(r.naver) : r.href, isNaver: !!r.naver };
  }
  if (!best || (origin && !best.isNaver)) return null; // 원문 주소는 이미 알고 있음
  return best.url;
}

// 구글 뉴스 링크 → 원래 기사 주소 (여러 건을 한 번에). 못 찾은 것은 null
// 외부 호출: 한 건에 1번 + 전체에 1번
export async function decodeGoogleMany(urls) {
  const out = urls.map((u) => (/^https?:\/\/news\.google\.com\//.test(u || "") ? null : u || null));
  const jobs = await Promise.all(urls.map(async (u, i) => {
    const id = (/news\.google\.com\/(?:rss\/)?articles\/([^?#/]+)/.exec(u || "") || [])[1];
    if (!id) return null;
    // 예전 형식은 링크 안에 원래 주소가 그대로 들어 있음
    try {
      const b64 = id.replace(/-/g, "+").replace(/_/g, "/");
      const bin = atob(b64 + "===".slice((b64.length + 3) % 4));
      const x = /https?:\/\/[\x21-\x7e]+/.exec(bin);
      if (x && x[0].length > 15 && !bin.includes("AU_yqL")) { out[i] = x[0]; return null; }
    } catch {}
    try {
      // /articles/ 주소는 구글이 로봇 확인 화면으로 막는다. /rss/articles/ 는 열린다.
      // hl·gl·ceid를 붙여야 주소를 한 번 더 넘기지 않는다(호출 횟수 절약).
      const r = await fetch(`https://news.google.com/rss/articles/${id}?hl=ko&gl=KR&ceid=KR:ko`, {
        headers: { "User-Agent": UA_PC, "Accept-Language": "ko-KR" }, signal: AbortSignal.timeout(8000),
      });
      const page = await r.text();
      const sg = (/data-n-a-sg="([^"]+)"/.exec(page) || [])[1];
      const ts = (/data-n-a-ts="([^"]+)"/.exec(page) || [])[1];
      return sg && ts ? { i, id, sg, ts } : null;
    } catch { return null; }
  }));
  const todo = jobs.filter(Boolean);
  if (!todo.length) return out;
  try {
    const req = [todo.map((j) => ["Fbv4je",
      `["garturlreq",[["X","X",["X","X"],null,null,1,1,"US:en",null,1,null,null,null,null,null,0,1],"X","X",1,[1,1,1],1,1,null,0,0,null,0],"${j.id}",${j.ts},"${j.sg}"]`,
      null, String(j.i + 1)])];
    const r = await fetch("https://news.google.com/_/DotsSplashUi/data/batchexecute", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8", "User-Agent": UA_PC },
      body: "f.req=" + encodeURIComponent(JSON.stringify(req)),
      signal: AbortSignal.timeout(8000),
    });
    const text = await r.text();
    for (const row of JSON.parse(text.slice(text.indexOf("[")))) {
      if (row[0] !== "wrb.fr" || !row[2]) continue;
      const u = JSON.parse(row[2])[1];
      const i = Number(row[6]) - 1;
      if (i >= 0 && i < out.length && /^https?:/.test(u)) out[i] = u;
    }
  } catch {}
  return out;
}
export const decodeGoogle = async (url) => (await decodeGoogleMany([url]))[0] || url;

// 스크랩 글에 넣을 링크: 네이버 링크 → 원문 링크 순. 외부 호출은 10건에 최대 21번
export async function resolveItems(list) {
  const [origins, pages] = await Promise.all([
    decodeGoogleMany(list.map((it) => it.url)),
    Promise.all(list.map((it) => naverSearchHtml(it.title))),
  ]);
  return list.map((it, i) => {
    const nav = pickNaverLink(pages[i], it.title, it.press, origins[i]);
    return { url: it.url, real: nav || origins[i] || it.url, google: !!origins[i], naver: !!pages[i] };
  });
}

// 네이버 '많이 본 뉴스' (언론사별 순위) → { keys: {"oid/aid": 순위}, titles: [{title, rank}] }
async function fetchRanking() {
  const keys = {}, titles = [];
  try {
    const r = await fetch("https://news.naver.com/main/ranking/popularDay.naver", {
      headers: { "User-Agent": UA_PC, "Accept-Language": "ko-KR" },
    });
    // 이 페이지는 EUC-KR이라 그냥 읽으면 제목이 깨져 구글 기사와 맞춰 볼 수 없다
    const cs = (/charset=([\w-]+)/i.exec(r.headers.get("content-type") || "") || [])[1] || "euc-kr";
    const html = new TextDecoder(cs.toLowerCase()).decode(await r.arrayBuffer());
    const boxes = html.split(/rankingnews_box(?![-_\w])/).slice(1);
    const parts = boxes.length ? boxes : [html];
    for (const box of parts) {
      let n = 0;
      const seen = new Set();
      const re = /<a[^>]+href="([^"]*naver\.com\/(?:mnews\/)?article\/(\d{3})\/(\d{10})[^"]*)"[^>]*>([\s\S]*?)<\/a>/g;
      let m;
      while ((m = re.exec(box))) {
        const k = `${m[2]}/${m[3]}`;
        const text = decodeEntities(m[4]);
        if (!seen.has(k)) { seen.add(k); n++; if (!(k in keys) || keys[k] > n) keys[k] = n; }
        if (text.length >= 10) titles.push({ title: text, rank: keys[k] });
      }
    }
  } catch (e) { /* 순위 수집 실패해도 계속 */ }
  return { keys, titles };
}

// 네이버 섹션(정치 100, 경제 101) 상단 헤드라인
async function fetchHeadlines(sid) {
  const items = [];
  try {
    const r = await fetch(`https://news.naver.com/section/${sid}`, {
      headers: { "User-Agent": UA_PC, "Accept-Language": "ko-KR" },
    });
    let html = await r.text();
    const hi = html.indexOf("as_headline");
    if (hi > 0) html = html.slice(hi);
    const chunks = html.split(/class="sa_item[\s"]/).slice(1, 13);
    for (const c of chunks) {
      const key = naverKey(c);
      if (!key) continue;
      const title = decodeEntities((/sa_text_strong"?[^>]*>([\s\S]*?)<\/strong>/.exec(c) || [])[1]);
      if (!title) continue;
      const press = decodeEntities((/sa_text_press"?[^>]*>([\s\S]*?)<\//.exec(c) || [])[1]);
      const desc = decodeEntities((/sa_text_lede"?[^>]*>([\s\S]*?)<\//.exec(c) || [])[1]);
      items.push({
        key, title, desc, url: naverUrl(key), origin: "", naver: true,
        press: press || OID_PRESS[key.slice(0, 3)] || null, time: 0, query: "헤드라인",
        headline: true,
      });
    }
  } catch (e) { /* 실패해도 검색 결과로 채움 */ }
  return items;
}

// ───────── 섹션 조립 ─────────
function matchRank(it, ranking) {
  if (ranking.keys[it.key]) return ranking.keys[it.key];
  let best = 0;
  for (const r of ranking.titles) if (similarity(r.title, it.title) >= 0.6 && (!best || r.rank < best)) best = r.rank;
  return best;
}

export async function buildSection(env, { mode, queries, sid, since: reqSince }, deps = {}) {
  // 기준 시각: 요청값(최대 7일 전까지), 없으면 어제 0시
  const minSince = Date.now() - 7 * 24 * 3600e3;
  const since = reqSince && reqSince > 0 ? Math.max(reqSince, minSince) : sinceYesterdayKST();
  const ranking = await (deps.fetchRanking || fetchRanking)();
  const useNaver = hasKeys(env);

  if (mode === "all") {
    const lists = await Promise.all(queries.map((q) =>
      useNaver ? searchAllSince(env, q, since) : googleAllSince(q, since)));
    const map = new Map(), seenTitle = new Set();
    for (const it of lists.flat()) {
      const tk = (it.press || "") + "|" + it.title.replace(/\s+/g, "");
      if (map.has(it.key) || seenTitle.has(tk)) continue;
      map.set(it.key, it); seenTitle.add(tk);
    }
    const items = [...map.values()].sort((a, b) => b.time - a.time);
    for (const it of items) { const r = matchRank(it, ranking); if (r) it.rank = r; }
    return { since, items, source: useNaver ? "naver" : "google" };
  }

  // popular: 검색 + 섹션 헤드라인 → 비슷한 제목끼리 묶고 화제성 순 정렬
  const jobs = [];
  const after = `after:${ymdKST(since - 24 * 3600e3)}`;
  for (const q of queries) {
    if (useNaver) {
      jobs.push(naverSearch(env, q, "sim").catch(() => []));
      jobs.push(naverSearch(env, q, "date").catch(() => []));
    } else {
      jobs.push(googleSearch(q, after).catch(() => []));
    }
  }
  const TOPIC = { "100": "NATION", "101": "BUSINESS", "104": "WORLD", "105": "TECHNOLOGY" };
  if (!useNaver && TOPIC[sid]) {
    jobs.push(googleFetch(`headlines/section/topic/${TOPIC[sid]}`)
      .then((xs) => xs.map((x) => ({ ...x, headline: true }))).catch(() => []));
  }
  const [heads, ...lists] = await Promise.all([
    sid ? (deps.fetchHeadlines || fetchHeadlines)(sid) : Promise.resolve([]),
    ...jobs,
  ]);
  const pool = new Map();
  for (const it of [...heads, ...lists.flat()]) {
    if (it.time && it.time < since) continue;
    const prev = pool.get(it.key);
    if (prev) { prev.headline = prev.headline || it.headline; if (!prev.time) prev.time = it.time; if (!prev.desc) prev.desc = it.desc; continue; }
    pool.set(it.key, { ...it });
  }

  // 비슷한 제목 묶기 (대표 기사는 순위·헤드라인·네이버 링크 우선)
  const clusters = [];
  for (const it of pool.values()) {
    it.rank = matchRank(it, ranking);
    const c = clusters.find((c) => similarity(c.items[0].title, it.title) >= 0.6);
    if (c) c.items.push(it); else clusters.push({ items: [it] });
  }
  const out = clusters.map((c) => {
    const best = [...c.items].sort((a, b) =>
      (b.rank ? 10 - b.rank : 0) - (a.rank ? 10 - a.rank : 0) ||
      (b.headline ? 1 : 0) - (a.headline ? 1 : 0) ||
      (b.naver ? 1 : 0) - (a.naver ? 1 : 0) ||
      b.time - a.time)[0];
    const anyRank = Math.min(...c.items.map((x) => x.rank || 99));
    const headline = c.items.some((x) => x.headline);
    const related = c.items.length - 1 + Math.max(0, ...c.items.map((x) => x.related || 0));
    const score = (anyRank < 99 ? 100 - anyRank * 10 : 0) + (headline ? 40 : 0) + Math.min(related + 1, 15) * 5;
    return { ...best, rank: anyRank < 99 ? anyRank : 0, headline, related, score };
  });
  out.sort((a, b) => b.score - a.score || b.time - a.time);
  return { since, items: out.slice(0, 40), source: useNaver ? "naver" : "google" };
}

// ───────── 라우팅 ─────────
export function makeHandler(INDEX_HTML) {
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      if (url.pathname === "/" || url.pathname === "/index.html") {
        return new Response(INDEX_HTML, { headers: { "content-type": "text/html; charset=utf-8" } });
      }
      if (url.pathname === "/manifest.json") {
        return Response.json({
          name: "아침 뉴스 스크랩", short_name: "뉴스스크랩", start_url: "/", display: "standalone",
          background_color: "#ffffff", theme_color: "#1f4fa3",
          icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
        });
      }
      if (url.pathname === "/icon.svg") {
        return new Response(
          '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="22" fill="#1f4fa3"/><text x="50" y="66" font-size="48" text-anchor="middle" fill="#fff" font-family="sans-serif" font-weight="700">뉴스</text></svg>',
          { headers: { "content-type": "image/svg+xml" } });
      }
      if (url.pathname === "/api/meta" && request.method === "POST") {
        if (env.APP_PASSWORD && request.headers.get("x-app-key") !== env.APP_PASSWORD) {
          return Response.json({ error: "비밀번호가 맞지 않습니다", auth: true }, { status: 401 });
        }
        const body = await request.json().catch(() => ({}));
        const urls = (body.urls || []).filter((u) => /^https?:\/\//.test(u)).slice(0, 30);
        return Response.json({ items: await Promise.all(urls.map(pageMeta)) });
      }
      if (url.pathname === "/api/resolve" && request.method === "POST") {
        if (env.APP_PASSWORD && request.headers.get("x-app-key") !== env.APP_PASSWORD) {
          return Response.json({ error: "비밀번호가 맞지 않습니다", auth: true }, { status: 401 });
        }
        const body = await request.json().catch(() => ({}));
        // 무료 요금제는 요청 한 번에 외부 호출 50번까지라 10건씩
        const list = (body.items || (body.urls || []).map((url) => ({ url }))).slice(0, 10);
        const items = await resolveItems(list);
        return Response.json({ items });
      }
      if (url.pathname === "/api/preview") {
        if (env.APP_PASSWORD && request.headers.get("x-app-key") !== env.APP_PASSWORD) {
          return Response.json({ error: "비밀번호가 맞지 않습니다", auth: true }, { status: 401 });
        }
        const u = url.searchParams.get("url") || "";
        const real = await decodeGoogle(u);
        if (!/^https?:\/\//.test(real) || real.includes("news.google.com")) return Response.json({ real, desc: "" });
        const m = await pageMeta(real);
        return Response.json({ real: m.finalUrl || real, desc: m.desc, press: m.press });
      }
      if (url.pathname === "/api/section") {
        if (env.APP_PASSWORD && request.headers.get("x-app-key") !== env.APP_PASSWORD) {
          return Response.json({ error: "비밀번호가 맞지 않습니다", auth: true }, { status: 401 });
        }
        const mode = url.searchParams.get("mode") === "all" ? "all" : "popular";
        const queries = (url.searchParams.get("q") || "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 6);
        const sid = url.searchParams.get("sid") || "";
        if (!queries.length && !sid) return Response.json({ error: "키워드가 없습니다" }, { status: 400 });
        try {
          const since = Number(url.searchParams.get("since")) || 0;
          return Response.json(await buildSection(env, { mode, queries, sid, since }), {
            headers: { "cache-control": "no-store" },
          });
        } catch (e) {
          return Response.json({ error: String(e.message || e) }, { status: 502 });
        }
      }
      return new Response("Not found", { status: 404 });
    },
  };
}
