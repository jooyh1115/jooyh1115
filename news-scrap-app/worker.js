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

const INDEX_HTML = "<!doctype html>\n<html lang=\"ko\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1,viewport-fit=cover\">\n<meta name=\"theme-color\" content=\"#1f4fa3\">\n<meta name=\"apple-mobile-web-app-capable\" content=\"yes\">\n<meta name=\"apple-mobile-web-app-title\" content=\"뉴스스크랩\">\n<link rel=\"manifest\" href=\"/manifest.json\">\n<link rel=\"icon\" href=\"/icon.svg\">\n<link rel=\"apple-touch-icon\" href=\"/icon.svg\">\n<title>아침 뉴스 스크랩</title>\n<style>\n:root{--bg:#f4f6f9;--card:#fff;--ink:#16202e;--sub:#5b6676;--line:#e2e6ec;--brand:#1f4fa3;--brand-soft:#e8eefa;--hot:#d6402b;--hot-soft:#fdecea;--ok:#1d8a52}\n@media (prefers-color-scheme:dark){:root{--bg:#10141a;--card:#1a2029;--ink:#e9edf3;--sub:#9aa5b4;--line:#2b333f;--brand:#7aa2ec;--brand-soft:#1f2a3d;--hot:#ff7a66;--hot-soft:#3a201d;--ok:#4cc488}}\n*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}\nhtml,body{margin:0;background:var(--bg);color:var(--ink);font-family:-apple-system,BlinkMacSystemFont,\"Apple SD Gothic Neo\",\"Noto Sans KR\",\"Malgun Gothic\",sans-serif;font-size:16px;line-height:1.45}\nbutton{font:inherit;color:inherit}\nheader{position:sticky;top:0;z-index:5;background:var(--card);border-bottom:1px solid var(--line);padding:calc(10px + env(safe-area-inset-top)) 16px 0}\n.top{display:flex;align-items:center;gap:8px}\n.top h1{font-size:18px;margin:0;flex:1}\n.top small{color:var(--sub);font-weight:500;font-size:13px;margin-left:6px}\n.icon-btn{border:0;background:var(--brand-soft);color:var(--brand);border-radius:10px;height:36px;min-width:36px;padding:0 10px;font-size:14px;font-weight:600}\n.tabs{display:flex;gap:6px;overflow-x:auto;padding:10px 0;scrollbar-width:none}\n.tabs::-webkit-scrollbar{display:none}\n.tab{flex:none;border:1px solid var(--line);background:var(--card);border-radius:999px;padding:6px 12px;font-size:14px;white-space:nowrap}\n.tab.on{background:var(--brand);border-color:var(--brand);color:#fff}\n.tab .n{display:inline-block;margin-left:4px;background:var(--hot);color:#fff;border-radius:999px;font-size:11px;padding:0 6px;font-weight:700}\n.since{display:flex;align-items:center;gap:6px;font-size:13px;color:var(--sub);padding:0 0 10px;white-space:nowrap}\n.since input{flex:1;min-width:0;max-width:220px;border:1px solid var(--line);border-radius:8px;padding:5px 6px;font-size:13px;background:var(--bg);color:var(--ink)}\n.since button{border:0;background:none;color:var(--brand);font-weight:600;font-size:13px;padding:4px}\n.meta button{border:0;background:var(--brand-soft);color:var(--brand);border-radius:8px;padding:4px 10px;font-size:13px;font-weight:600;flex:none}\n.paste-box{width:100%;min-height:150px;border:1px solid var(--line);border-radius:12px;padding:10px 12px;font:14px/1.5 inherit;font-family:inherit;background:var(--card);color:var(--ink);resize:vertical}\n.b-new{background:#e5f6ec;color:var(--ok)}\n@media (prefers-color-scheme:dark){.b-new{background:#173326}}\nmain{padding:12px 16px 110px;max-width:760px;margin:0 auto}\n.meta{display:flex;justify-content:space-between;align-items:center;color:var(--sub);font-size:13px;margin:2px 2px 10px;gap:8px}\n.filter{width:100%;border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:10px;padding:9px 12px;font-size:15px;margin-bottom:10px}\n.card{display:flex;gap:12px;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px;margin-bottom:10px;cursor:pointer}\n.card.sel{border-color:var(--brand);box-shadow:0 0 0 1px var(--brand) inset;background:linear-gradient(0deg,var(--brand-soft),var(--brand-soft)) padding-box}\n.card input{flex:none;width:22px;height:22px;margin-top:2px;accent-color:var(--brand)}\n.body{min-width:0;flex:1}\n.line1{display:flex;flex-wrap:wrap;gap:4px 6px;align-items:center;font-size:12.5px;color:var(--sub);margin-bottom:3px}\n.press{font-weight:700;color:var(--ink)}\n.badge{border-radius:6px;padding:0 6px;font-size:11.5px;font-weight:700;line-height:18px}\n.b-hot{background:var(--hot-soft);color:var(--hot)}\n.b-head{background:var(--brand-soft);color:var(--brand)}\n.b-rel{background:var(--bg);color:var(--sub)}\n.title{font-weight:700;font-size:15.5px;word-break:keep-all;overflow-wrap:anywhere}\n.desc{color:var(--sub);font-size:14px;margin-top:4px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}\n.desc.open{-webkit-line-clamp:unset}\n.acts{display:flex;gap:14px;margin-top:6px;font-size:13px}\n.acts a,.acts button{color:var(--brand);text-decoration:none;background:none;border:0;padding:0;font-weight:600}\n.empty,.err{text-align:center;color:var(--sub);padding:40px 10px}\n.err{color:var(--hot)}\n.more{width:100%;border:1px dashed var(--line);background:none;border-radius:12px;padding:12px;color:var(--sub)}\n.spin{width:28px;height:28px;border:3px solid var(--line);border-top-color:var(--brand);border-radius:50%;animation:s 0.8s linear infinite;margin:40px auto}\n@keyframes s{to{transform:rotate(360deg)}}\n.bar{position:fixed;left:0;right:0;bottom:0;z-index:6;background:var(--card);border-top:1px solid var(--line);padding:10px 16px calc(10px + env(safe-area-inset-bottom));display:flex;gap:10px;align-items:center}\n.bar .cnt{flex:1;font-size:14px;color:var(--sub)}\n.bar .cnt b{color:var(--ink);font-size:16px}\n.primary{border:0;background:var(--brand);color:#fff;border-radius:12px;padding:12px 18px;font-weight:700;font-size:15px}\n.primary:disabled{opacity:.4}\n.ghost{border:1px solid var(--line);background:var(--card);border-radius:12px;padding:12px 14px;font-weight:600;font-size:15px}\n.sheet-bg{position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:10;display:none;align-items:flex-end;justify-content:center}\n.sheet-bg.on{display:flex}\n.sheet{background:var(--card);width:100%;max-width:760px;max-height:92vh;border-radius:18px 18px 0 0;padding:16px 16px calc(16px + env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:10px}\n.sheet h2{margin:0;font-size:17px;display:flex;justify-content:space-between;align-items:center}\n.sheet textarea{width:100%;flex:1;min-height:45vh;border:1px solid var(--line);border-radius:12px;padding:12px;font:14px/1.5 inherit;font-family:inherit;background:var(--bg);color:var(--ink);resize:none}\n.row{display:flex;gap:8px}\n.row>*{flex:1}\n.toast{position:fixed;left:50%;bottom:90px;transform:translateX(-50%);background:#222;color:#fff;padding:10px 16px;border-radius:999px;font-size:14px;z-index:20;opacity:0;transition:opacity .2s;pointer-events:none}\n.toast.on{opacity:.92}\n.set-sec{border:1px solid var(--line);border-radius:12px;padding:10px;display:flex;flex-direction:column;gap:6px}\n.set-sec label{font-size:12.5px;color:var(--sub)}\n.set-sec input,.set-sec select,.pw{width:100%;border:1px solid var(--line);border-radius:8px;padding:8px 10px;font-size:15px;background:var(--bg);color:var(--ink)}\n.set-sec .row button{border:1px solid var(--line);background:var(--card);border-radius:8px;padding:6px;font-size:13px}\n.scroll{overflow:auto;display:flex;flex-direction:column;gap:10px;padding-bottom:4px}\n.hint{font-size:12.5px;color:var(--sub);margin:0}\n</style>\n</head>\n<body>\n<header>\n  <div class=\"top\">\n    <h1>뉴스 스크랩<small id=\"today\"></small></h1>\n    <button class=\"icon-btn\" id=\"reload\" aria-label=\"새로고침\">↻</button>\n    <button class=\"icon-btn\" id=\"openSet\" aria-label=\"설정\">설정</button>\n  </div>\n  <nav class=\"tabs\" id=\"tabs\"></nav>\n  <div class=\"since\"><b style=\"color:var(--ink)\">기준</b><input type=\"datetime-local\" id=\"since\"><span>~ 지금</span><button id=\"sinceReset\">초기화</button></div>\n</header>\n<main id=\"main\"></main>\n\n<div class=\"bar\">\n  <div class=\"cnt\">선택 <b id=\"selCnt\">0</b>건 <button class=\"icon-btn\" id=\"clearSel\" style=\"height:28px;margin-left:6px;font-size:12px\">모두 해제</button></div>\n  <button class=\"primary\" id=\"make\" disabled>스크랩 만들기</button>\n</div>\n\n<div class=\"sheet-bg\" id=\"outSheet\">\n  <div class=\"sheet\">\n    <h2>스크랩 글 <button class=\"icon-btn\" data-close>닫기</button></h2>\n    <p class=\"hint\">필요하면 여기서 직접 고친 뒤 복사하세요.</p>\n    <textarea id=\"outText\"></textarea>\n    <button class=\"primary\" id=\"copy\">복사하기</button>\n  </div>\n</div>\n\n<div class=\"sheet-bg\" id=\"setSheet\">\n  <div class=\"sheet\">\n    <h2>설정 <button class=\"icon-btn\" data-close>닫기</button></h2>\n    <div class=\"scroll\" id=\"setBody\"></div>\n    <div class=\"row\">\n      <button class=\"ghost\" id=\"resetSet\">기본값으로</button>\n      <button class=\"primary\" id=\"saveSet\">저장</button>\n    </div>\n  </div>\n</div>\n<div class=\"toast\" id=\"toast\"></div>\n\n<script>\nconst DEFAULT_SECTIONS = [\n  { id: \"me\",  title: \"의원님 관련 주요 보도\", queries: \"염태영\", mode: \"all\", sid: \"\", check: \"all\" },\n  { id: \"pol\", title: \"정치 관련 주요기사\", queries: \"대통령실,국회,여야\", mode: \"popular\", sid: \"100\", check: \"top3\" },\n  { id: \"dem\", title: \"더불어민주당 동정\", queries: \"더불어민주당,민주당\", mode: \"popular\", sid: \"\", check: \"top3\" },\n  { id: \"ppp\", title: \"국민의힘 동정\", queries: \"국민의힘\", mode: \"popular\", sid: \"\", check: \"top3\" },\n  { id: \"eco\", title: \"경제 관련 주요기사\", queries: \"경제,부동산,증시\", mode: \"popular\", sid: \"101\", check: \"top3\" },\n];\nconst WD = \"일월화수목금토\";\nconst PAGE = 30;\nconst $ = (s, el = document) => el.querySelector(s);\n\nconst store = {\n  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },\n  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },\n};\n\nfunction kstNow() { return new Date(Date.now() + 9 * 3600e3); }\nfunction todayKey() { const d = kstNow(); return d.toISOString().slice(0, 10); }\nfunction todayLabel() {\n  const d = kstNow();\n  return `${String(d.getUTCMonth() + 1).padStart(2, \"0\")}/${String(d.getUTCDate()).padStart(2, \"0\")}(${WD[d.getUTCDay()]})`;\n}\nfunction fmtTime(t) {\n  if (!t) return \"\";\n  const diff = (Date.now() - t) / 60000;\n  if (diff < 60) return `${Math.max(1, Math.round(diff))}분 전`;\n  if (diff < 60 * 12) return `${Math.round(diff / 60)}시간 전`;\n  const d = new Date(t + 9 * 3600e3);\n  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${String(d.getUTCHours()).padStart(2, \"0\")}:${String(d.getUTCMinutes()).padStart(2, \"0\")}`;\n}\nfunction toast(msg) { const t = $(\"#toast\"); t.textContent = msg; t.classList.add(\"on\"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove(\"on\"), 1800); }\nfunction esc(s) { return String(s ?? \"\").replace(/[&<>\"']/g, (c) => ({ \"&\": \"&amp;\", \"<\": \"&lt;\", \">\": \"&gt;\", '\"': \"&quot;\", \"'\": \"&#39;\" }[c])); }\n\nlet sections = store.get(\"sections\", DEFAULT_SECTIONS);\nlet active = sections[0]?.id;\nconst data = {};          // id -> {state:'loading'|'ok'|'err', items, error, shown}\n// marks[id] = {key:true}: '처음에 모두 체크' 섹션이면 해제한 기사, 아니면 체크한 기사\nlet marks = store.get(\"marks:\" + todayKey(), {});\nconst filters = {};\n\nfunction saveSel() { store.set(\"marks:\" + todayKey(), marks); }\n// 처음 체크 방식: all(전부) / top3(상위 3건) / none(없음)\nfunction checkMode(sec) { return sec.check || (sec.mode === \"all\" ? \"all\" : \"top3\"); }\nfunction defaultOn(sec, key) {\n  const c = checkMode(sec);\n  if (c === \"all\") return true;\n  if (c === \"none\") return false;\n  const items = data[sec.id]?.items || [];\n  return items.slice(0, 3).some((it) => it.key === key);\n}\nfunction isSel(sec, key) { const m = (marks[sec.id] || {})[key]; const d = defaultOn(sec, key); return m ? !d : d; }\nfunction selItems(sec) { const d = data[sec.id]; return d?.state === \"ok\" ? d.items.filter((it) => isSel(sec, it.key)) : []; }\nfunction selCount(id) { const sec = sections.find((s) => s.id === id); return sec ? selItems(sec).length : 0; }\nfunction totalSel() { return sections.reduce((n, s) => n + selCount(s.id), 0) + pasteSel().length; }\n\n// ───── 붙여넣기: 다른 곳에서 받은 의원님 기사 목록 ─────\nconst PASTE = \"__paste\";\nlet pasted = store.get(\"paste:\" + todayKey(), { text: \"\", items: [] });\nfunction savePaste() { store.set(\"paste:\" + todayKey(), pasted); }\nfunction homeSec() { return sections.find((s) => s.id === \"me\") || sections.find((s) => s.mode === \"all\") || sections[0]; }\nfunction normUrl(u) {\n  const k = /naver\\.com\\/(?:mnews\\/)?article\\/(\\d{3})\\/(\\d{10})/.exec(u || \"\");\n  if (k) return \"naver:\" + k[1] + \"/\" + k[2];\n  return String(u || \"\").trim().replace(/^https?:\\/\\/(www\\.|m\\.)?/i, \"\").replace(/[?#].*$/, (q) => {\n    const keep = /[?&](idxno|no|id|aid|article_id|newsid|news_id|idx)=([^&#]+)/i.exec(q);\n    return keep ? `?${keep[1]}=${keep[2]}` : \"\";\n  }).replace(/\\/+$/, \"\").toLowerCase();\n}\nfunction bigrams(t) { t = t.replace(/[^\\p{L}\\p{N}]/gu, \"\"); const b = new Set(); for (let i = 0; i < t.length - 1; i++) b.add(t.slice(i, i + 2)); return b; }\nfunction simTitle(a, b) { const A = bigrams(a || \"\"), B = bigrams(b || \"\"); if (!A.size || !B.size) return 0; let n = 0; for (const x of A) if (B.has(x)) n++; return n / Math.min(A.size, B.size); }\nfunction dupOf(p) {\n  const h = homeSec(), d = h && data[h.id];\n  if (!d || d.state !== \"ok\") return null;\n  const nu = normUrl(p.url);\n  return d.items.find((it) => normUrl(it.url) === nu || normUrl(realUrl(it)) === nu || (it.origin && normUrl(it.origin) === nu) || (p.title && simTitle(it.title, p.title) >= 0.6)) || null;\n}\nfunction pasteOn(p) { return p.on ?? !dupOf(p); }\nfunction pasteSel() { return pasted.items.filter(pasteOn); }\nfunction parsePaste(text) {\n  const out = [], seen = new Set();\n  let last = \"\";\n  const strip = (l) => l.replace(/^[^\\p{L}\\p{N}\\[\\(\"'‘“]+/u, \"\").trim();\n  for (const raw of text.split(/\\r?\\n/)) {\n    const l = raw.trim();\n    if (!l) continue;\n    if (/^[ㅡ\\-=─━_~*·.]{3,}$/.test(l)) { last = \"\"; continue; }\n    const m = l.match(/https?:\\/\\/[^\\s<>\"']+/);\n    if (m) {\n      const url = m[0].replace(/[),.\\]]+$/, \"\");\n      let title = strip(l.replace(m[0], \"\"));\n      if (title.length < 4) title = last;\n      last = \"\";\n      if (!seen.has(normUrl(url))) { seen.add(normUrl(url)); out.push({ key: \"p:\" + normUrl(url), url, title }); }\n      continue;\n    }\n    if (/[:：]$/.test(l) && l.length < 30) { last = \"\"; continue; }\n    last = strip(l);\n  }\n  return out;\n}\nfunction setAll(sec, on) {\n  marks[sec.id] = {};\n  for (const it of data[sec.id]?.items || []) if (defaultOn(sec, it.key) !== on) marks[sec.id][it.key] = true;\n  saveSel();\n}\n\n// 기준 시각 (하루 동안 유지, 다음날 기본값으로)\nfunction pad(n) { return String(n).padStart(2, \"0\"); }\nfunction toLocalInput(t) { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; }\nfunction defaultSince() { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime() - 24 * 3600e3; }\nlet since = store.get(\"since:\" + todayKey(), 0) || defaultSince();\nfunction fmtSince(t) { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}(${WD[d.getDay()]}) ${pad(d.getHours())}:${pad(d.getMinutes())}`; }\n\nasync function load(sec, force) {\n  if (data[sec.id]?.state === \"loading\") return;\n  if (data[sec.id]?.state === \"ok\" && !force) return;\n  data[sec.id] = { state: \"loading\" };\n  if (sec.id === active) render();\n  try {\n    const qs = new URLSearchParams({ mode: sec.mode, q: sec.queries, sid: sec.sid || \"\", since: String(since) });\n    const r = await fetch(\"/api/section?\" + qs, { headers: { \"x-app-key\": store.get(\"pw\", \"\") } });\n    const j = await r.json().catch(() => ({ error: \"서버 응답을 읽지 못했습니다\" }));\n    if (j.auth) { askPassword(); throw new Error(j.error); }\n    if (!r.ok) throw new Error(j.error || r.status);\n    data[sec.id] = { state: \"ok\", items: j.items, since: j.since, shown: PAGE };\n  } catch (e) {\n    data[sec.id] = { state: \"err\", error: String(e.message || e) };\n  }\n  if (sec.id === active || (active === PASTE && sec === homeSec())) render(); else renderTabs();\n}\n\nfunction askPassword() {\n  const pw = prompt(\"앱 비밀번호를 입력하세요\");\n  if (pw != null) { store.set(\"pw\", pw); setTimeout(() => sections.forEach((s) => load(s, true)), 0); }\n}\n\nfunction renderTabs() {\n  const h = homeSec();\n  $(\"#tabs\").innerHTML = sections.map((s) => {\n    const n = selCount(s.id);\n    const btn = `<button class=\"tab ${s.id === active ? \"on\" : \"\"}\" data-tab=\"${esc(s.id)}\">${esc(s.title.replace(/ ?(관련 )?주요(보도|기사| 보도)$/, \"\").replace(/ 동정$/, \"\"))}${n ? `<span class=\"n\">${n}</span>` : \"\"}</button>`;\n    if (s !== h) return btn;\n    const pn = pasteSel().length;\n    return btn + `<button class=\"tab ${active === PASTE ? \"on\" : \"\"}\" data-tab=\"${PASTE}\">붙여넣기${pn ? `<span class=\"n\">${pn}</span>` : \"\"}</button>`;\n  }).join(\"\");\n  $(\"#selCnt\").textContent = totalSel();\n  $(\"#make\").disabled = totalSel() === 0;\n}\n\nfunction renderPaste() {\n  const h = homeSec(), d = h && data[h.id];\n  const ready = d && d.state === \"ok\";\n  const items = pasted.items;\n  const nNew = items.filter((p) => !dupOf(p)).length;\n  $(\"#main\").innerHTML =\n    `<p class=\"hint\" style=\"margin:0 2px 8px\">다른 곳에서 받은 기사 목록을 그대로 붙여넣으세요. '${esc(h?.title || \"의원님\")}' 탭 기사와 비교해서 겹치지 않는 기사는 자동으로 체크하고, 스크랩 글에서 그 섹션 기사 밑에 붙입니다.</p>` +\n    `<textarea class=\"paste-box\" id=\"pasteText\" placeholder=\"예)\\n염태영 NEWS:\\n📢 기사 제목\\n🔗 https://...\">${esc(pasted.text)}</textarea>` +\n    `<div class=\"row\" style=\"margin:8px 0 12px\"><button class=\"ghost\" data-pclear>비우기</button><button class=\"primary\" data-pgo>비교해서 추가</button></div>` +\n    `<button class=\"more\" data-pskip style=\"margin-bottom:12px\">${items.length ? \"의원님 기사 보러 가기 →\" : \"붙여넣을 게 없어요, 건너뛰기 →\"}</button>` +\n    (items.length\n      ? `<div class=\"meta\"><span>붙여넣은 <b>${items.length}</b>건 · 새 기사 ${ready ? nNew : \"?\"}건 · 겹침 ${ready ? items.length - nNew : \"?\"}건</span></div>` +\n        (ready ? \"\" : `<p class=\"hint\" style=\"margin:0 2px 8px\">'${esc(h?.title || \"\")}' 탭 기사를 불러오는 중이라 아직 중복 비교 전입니다.</p>`) +\n        items.map((p) => {\n          const dup = dupOf(p), on = pasteOn(p);\n          const badge = !ready ? \"\" : dup ? `<span class=\"badge b-rel\">겹침: 이미 목록에 있음</span>` : `<span class=\"badge b-new\">새 기사</span>`;\n          return `<div class=\"card ${on ? \"sel\" : \"\"}\" data-pkey=\"${esc(p.key)}\">\n            <input type=\"checkbox\" ${on ? \"checked\" : \"\"} aria-label=\"선택\">\n            <div class=\"body\">\n              <div class=\"line1\"><span class=\"press\">${esc(p.press || \"언론사 확인 중\")}</span>${badge}</div>\n              <div class=\"title\">${esc(p.title || \"(제목 없음)\")}</div>\n              ${dup ? `<div class=\"desc\">목록의 기사: [${esc(dup.press || \"\")}] ${esc(dup.title)}</div>` : \"\"}\n              <div class=\"acts\"><a href=\"${esc(p.url)}\" target=\"_blank\" rel=\"noopener\">기사 보기</a></div>\n            </div></div>`;\n        }).join(\"\")\n      : \"\");\n}\n\nasync function runPaste() {\n  const text = $(\"#pasteText\").value;\n  const items = parsePaste(text);\n  if (!items.length) { toast(\"링크(http...)를 찾지 못했어요\"); return; }\n  const prev = Object.fromEntries(pasted.items.map((p) => [p.key, p]));\n  pasted = { text, items: items.map((p) => ({ ...p, press: prev[p.key]?.press, on: prev[p.key]?.on })) };\n  savePaste(); render();\n  try {\n    const r = await fetch(\"/api/meta\", {\n      method: \"POST\",\n      headers: { \"content-type\": \"application/json\", \"x-app-key\": store.get(\"pw\", \"\") },\n      body: JSON.stringify({ urls: items.map((p) => p.url) }),\n    });\n    const j = await r.json();\n    for (const m of j.items || []) {\n      const p = pasted.items.find((x) => x.url === m.url);\n      if (!p) continue;\n      p.press = m.press || p.press;\n      if (!p.title && m.title) p.title = m.title;\n    }\n  } catch {}\n  for (const p of pasted.items) if (!p.press) { try { p.press = new URL(p.url).hostname.replace(/^www\\./, \"\"); } catch {} }\n  savePaste(); render();\n  const nNew = pasted.items.filter((p) => !dupOf(p)).length;\n  toast(`${pasted.items.length}건 중 새 기사 ${nNew}건을 추가했어요`);\n}\n\nfunction render() {\n  renderTabs();\n  if (active === PASTE) { renderPaste(); return; }\n  const sec = sections.find((s) => s.id === active);\n  const main = $(\"#main\");\n  if (!sec) { main.innerHTML = `<div class=\"empty\">설정에서 섹션을 추가하세요.</div>`; return; }\n  const d = data[sec.id];\n  if (!d || d.state === \"loading\") { main.innerHTML = `<div class=\"spin\"></div>`; return; }\n  if (d.state === \"err\") {\n    main.innerHTML = `<div class=\"err\">불러오지 못했습니다<br><small>${esc(d.error)}</small></div><button class=\"more\" data-retry>다시 시도</button>`;\n    return;\n  }\n  const f = (filters[sec.id] || \"\").trim();\n  let items = d.items;\n  if (f) items = items.filter((it) => (it.title + \" \" + it.desc + \" \" + (it.press || \"\")).includes(f));\n  const n = selCount(sec.id), all = n === d.items.length && n > 0;\n  const head = sec.mode === \"all\"\n    ? `${fmtSince(since)} 이후 <b>${d.items.length}</b>건 · 최신순 · 선택 ${n}`\n    : `화제순 <b>${d.items.length}</b>건 · 선택 ${n}`;\n  const shown = items.slice(0, d.shown);\n  main.innerHTML =\n    `<div class=\"meta\"><span>${head}</span>${d.items.length ? `<button data-all=\"${all ? 0 : 1}\">${all ? \"전체 해제\" : \"전체 선택\"}</button>` : \"\"}</div>` +\n    `<input class=\"filter\" type=\"search\" placeholder=\"목록 안에서 찾기 (예: 수원)\" value=\"${esc(f)}\" data-filter>` +\n    (shown.length ? shown.map((it) => card(it, isSel(sec, it.key))).join(\"\") : `<div class=\"empty\">해당 기사가 없습니다.</div>`) +\n    (items.length > d.shown ? `<button class=\"more\" data-more>더 보기 (${items.length - d.shown}건 남음)</button>` : \"\");\n}\n\nfunction card(it, on) {\n  const badges = [];\n  if (it.rank) badges.push(`<span class=\"badge b-hot\">많이 본 ${it.rank}위</span>`);\n  if (it.headline) badges.push(`<span class=\"badge b-head\">헤드라인</span>`);\n  if (it.related) badges.push(`<span class=\"badge b-rel\">비슷한 기사 ${it.related}건</span>`);\n  return `<div class=\"card ${on ? \"sel\" : \"\"}\" data-key=\"${esc(it.key)}\">\n    <input type=\"checkbox\" ${on ? \"checked\" : \"\"} aria-label=\"선택\">\n    <div class=\"body\">\n      <div class=\"line1\"><span class=\"press\">${esc(it.press || \"언론사 미상\")}</span><span>${fmtTime(it.time)}</span>${badges.join(\"\")}</div>\n      <div class=\"title\">${esc(it.title)}</div>\n      ${it.desc ? `<div class=\"desc\">${esc(it.desc)}</div>` : `<div class=\"desc\" hidden></div>`}\n      <div class=\"acts\"><a href=\"${esc(it.url)}\" target=\"_blank\" rel=\"noopener\">기사 보기</a><button data-expand>${it.desc ? \"미리보기 펼치기\" : \"요약 보기\"}</button></div>\n    </div></div>`;\n}\n\n// 구글 뉴스 링크 → 원래 기사 주소 (스크랩 글에는 원래 주소를 씀)\nlet resolved = store.get(\"resolved\", {});\nlet linkFail = \"\"; // 링크를 못 바꿨을 때 원인 (토스트에 표시)\nfunction realUrl(it) { return resolved[it.url] || it.url; }\nasync function resolveLinks(items) {\n  const seen = new Set();\n  linkFail = \"\";\n  const todo = items.filter((it) => it.url.includes(\"news.google.com\") && !resolved[it.url] && !seen.has(it.url) && seen.add(it.url))\n    .map((it) => ({ url: it.url, title: it.title, press: it.press }));\n  for (let i = 0; i < todo.length; i += 10) {\n    try {\n      const r = await fetch(\"/api/resolve\", {\n        method: \"POST\",\n        headers: { \"content-type\": \"application/json\", \"x-app-key\": store.get(\"pw\", \"\") },\n        body: JSON.stringify({ items: todo.slice(i, i + 10) }),\n      });\n      const j = await r.json();\n      if (!r.ok) linkFail = j.auth ? \"앱 비밀번호 확인 필요\" : \"서버 오류 \" + r.status;\n      for (const x of j.items || []) {\n        if (x.real && !x.real.includes(\"news.google.com\")) resolved[x.url] = x.real;\n        else linkFail = x.naver ? \"구글 응답 없음\" : x.google ? \"네이버 응답 없음\" : \"구글·네이버 응답 없음\";\n      }\n    } catch { linkFail = \"서버 연결 실패\"; }\n  }\n  const keys = Object.keys(resolved);\n  if (keys.length > 2000) for (const k of keys.slice(0, keys.length - 2000)) delete resolved[k];\n  store.set(\"resolved\", resolved);\n}\nasync function loadPreview(key, cardEl, btn) {\n  const it = Object.values(data).flatMap((d) => d.items || []).find((x) => x.key === key);\n  if (!it) return;\n  btn.textContent = \"불러오는 중…\";\n  try {\n    const r = await fetch(\"/api/preview?url=\" + encodeURIComponent(it.url), { headers: { \"x-app-key\": store.get(\"pw\", \"\") } });\n    const j = await r.json();\n    it.desc = j.desc || \"\";\n  } catch {}\n  const desc = cardEl.querySelector(\".desc\");\n  desc.textContent = it.desc || \"요약을 가져오지 못했습니다. '기사 보기'로 확인하세요.\";\n  desc.hidden = false; desc.classList.add(\"open\");\n  btn.textContent = \"접기\";\n}\n\nfunction buildText() {\n  const label = todayLabel();\n  const blocks = [];\n  const h = homeSec();\n  for (const s of sections) {\n    let items = selItems(s);\n    if (s === h) items = items.concat(pasteSel());\n    if (!items.length) continue;\n    blocks.push(`■  ${label} ${s.title}\\n\\n` + items.map((it) => `[${it.press || \"언론사\"}] ${it.title}\\n${realUrl(it)}`).join(\"\\n\\n\"));\n  }\n  return blocks.join(\"\\n\\n\") + \"\\n\";\n}\n\n// ───── 이벤트 ─────\ndocument.addEventListener(\"click\", (e) => {\n  const t = e.target;\n  const tab = t.closest(\"[data-tab]\");\n  if (tab) { active = tab.dataset.tab; window.scrollTo(0, 0); render(); return; }\n  if (t.closest(\"[data-close]\")) { t.closest(\".sheet-bg\").classList.remove(\"on\"); return; }\n  if (t.matches(\".sheet-bg\")) { t.classList.remove(\"on\"); return; }\n  if (t.closest(\"[data-retry]\")) { load(sections.find((s) => s.id === active), true); return; }\n  const ab = t.closest(\"[data-all]\");\n  if (ab) { setAll(sections.find((s) => s.id === active), ab.dataset.all === \"1\"); render(); return; }\n  if (t.closest(\"[data-more]\")) { data[active].shown += PAGE; render(); return; }\n  if (t.closest(\"[data-expand]\")) {\n    const cardEl = t.closest(\".card\"), desc = cardEl.querySelector(\".desc\");\n    if (desc.hidden) { loadPreview(cardEl.dataset.key, cardEl, t); return; }\n    desc.classList.toggle(\"open\");\n    t.textContent = desc.classList.contains(\"open\") ? \"접기\" : \"미리보기 펼치기\";\n    return;\n  }\n  if (t.closest(\"[data-pgo]\")) { runPaste(); return; }\n  if (t.closest(\"[data-pskip]\")) { store.set(\"pskip:\" + todayKey(), 1); active = homeSec()?.id; window.scrollTo(0, 0); render(); return; }\n  if (t.closest(\"[data-pclear]\")) { if (!pasted.items.length || confirm(\"붙여넣은 기사를 비울까요?\")) { pasted = { text: \"\", items: [] }; savePaste(); render(); } return; }\n  if (t.closest(\"a\")) return;\n  const pc = t.closest(\"[data-pkey]\");\n  if (pc) {\n    const p = pasted.items.find((x) => x.key === pc.dataset.pkey);\n    p.on = !pasteOn(p); savePaste();\n    pc.classList.toggle(\"sel\", p.on); pc.querySelector(\"input\").checked = p.on;\n    renderTabs(); return;\n  }\n  const c = t.closest(\".card\");\n  if (c) {\n    const key = c.dataset.key;\n    const sec = sections.find((s) => s.id === active);\n    marks[active] = marks[active] || {};\n    if (marks[active][key]) delete marks[active][key]; else marks[active][key] = true;\n    saveSel();\n    const on = isSel(sec, key);\n    c.classList.toggle(\"sel\", on);\n    c.querySelector(\"input\").checked = on;\n    renderTabs();\n    const n = selCount(active), btn = $(\"[data-all]\"), m = $(\".meta span\");\n    if (m) m.innerHTML = m.innerHTML.replace(/선택 \\d+$/, \"선택 \" + n);\n    if (btn) { const all = n === data[active].items.length; btn.dataset.all = all ? 0 : 1; btn.textContent = all ? \"전체 해제\" : \"전체 선택\"; }\n  }\n});\ndocument.addEventListener(\"input\", (e) => {\n  if (e.target.id === \"pasteText\") { pasted.text = e.target.value; savePaste(); return; }\n  if (e.target.matches(\"[data-filter]\")) {\n    filters[active] = e.target.value;\n    const pos = e.target.selectionStart;\n    render();\n    const el = $(\"[data-filter]\"); el.focus(); try { el.setSelectionRange(pos, pos); } catch {}\n  }\n});\n$(\"#reload\").onclick = () => { sections.forEach((s) => load(s, true)); toast(\"새로 불러오는 중\"); };\n$(\"#clearSel\").onclick = () => { if (totalSel() && confirm(\"모든 탭의 선택을 해제할까요?\")) { sections.forEach((s) => setAll(s, false)); render(); } };\nfunction applySince(t) {\n  since = t; store.set(\"since:\" + todayKey(), t);\n  $(\"#since\").value = toLocalInput(t);\n  marks = {}; saveSel();\n  sections.forEach((s) => load(s, true));\n}\n$(\"#since\").onchange = (e) => {\n  const t = new Date(e.target.value).getTime();\n  if (!t) return;\n  const min = Date.now() - 7 * 24 * 3600e3;\n  if (t < min) { toast(\"최대 7일 전까지만 볼 수 있어요\"); applySince(min); return; }\n  if (t > Date.now()) { toast(\"지금보다 이른 시각을 골라 주세요\"); $(\"#since\").value = toLocalInput(since); return; }\n  applySince(t); toast(fmtSince(t) + \" 이후 기사로 다시 불러옵니다\");\n};\n$(\"#sinceReset\").onclick = () => applySince(defaultSince());\n$(\"#make\").onclick = async () => {\n  const btn = $(\"#make\");\n  const all = sections.flatMap((s) => selItems(s));\n  if (all.some((it) => it.url.includes(\"news.google.com\") && !resolved[it.url])) {\n    btn.disabled = true; btn.textContent = \"링크 정리 중…\";\n    await resolveLinks(all);\n    btn.textContent = \"스크랩 만들기\"; btn.disabled = false;\n  }\n  $(\"#outText\").value = buildText();\n  $(\"#outSheet\").classList.add(\"on\");\n  const left = all.filter((it) => realUrl(it).includes(\"news.google.com\")).length;\n  if (left) toast(`${left}건은 원래 주소를 못 찾아 구글 링크로 남았어요${linkFail ? ` (${linkFail})` : \"\"}`);\n};\n$(\"#copy\").onclick = async () => {\n  const v = $(\"#outText\").value;\n  try { await navigator.clipboard.writeText(v); } catch { $(\"#outText\").select(); document.execCommand(\"copy\"); }\n  toast(\"복사했습니다. 카톡 등에 붙여넣으세요\");\n};\n\n\n// ───── 설정 ─────\nfunction renderSettings() {\n  $(\"#setBody\").innerHTML =\n    `<p class=\"hint\">섹션별 키워드는 쉼표로 구분합니다. '전체'는 어제 0시부터 지금까지 나온 기사를 모두 최신순으로, '화제순'은 많이 본 뉴스·헤드라인·보도량 순으로 보여줍니다.</p>` +\n    sections.map((s, i) => `<div class=\"set-sec\" data-i=\"${i}\">\n      <label>섹션 이름</label><input data-k=\"title\" value=\"${esc(s.title)}\">\n      <label>검색 키워드</label><input data-k=\"queries\" value=\"${esc(s.queries)}\">\n      <div class=\"row\">\n        <div><label>방식</label><select data-k=\"mode\"><option value=\"all\" ${s.mode === \"all\" ? \"selected\" : \"\"}>전체 (최신순)</option><option value=\"popular\" ${s.mode !== \"all\" ? \"selected\" : \"\"}>화제순</option></select></div>\n        <div><label>네이버 헤드라인</label><select data-k=\"sid\">${[[\"\", \"사용 안 함\"], [\"100\", \"정치\"], [\"101\", \"경제\"], [\"102\", \"사회\"], [\"103\", \"생활/문화\"], [\"104\", \"세계\"], [\"105\", \"IT/과학\"]].map(([v, n]) => `<option value=\"${v}\" ${s.sid === v ? \"selected\" : \"\"}>${n}</option>`).join(\"\")}</select></div>\n      </div>\n      <label>처음 열 때 체크</label><select data-k=\"check\">${[[\"all\", \"전부 체크\"], [\"top3\", \"위에서 3건만 체크\"], [\"none\", \"체크 안 함\"]].map(([v, n]) => `<option value=\"${v}\" ${checkMode(s) === v ? \"selected\" : \"\"}>${n}</option>`).join(\"\")}</select>\n      <div class=\"row\"><button data-mv=\"-1\">위로</button><button data-mv=\"1\">아래로</button><button data-rm>삭제</button></div>\n    </div>`).join(\"\") +\n    `<button class=\"ghost\" id=\"addSec\">+ 섹션 추가</button>\n     <div class=\"set-sec\"><label>앱 비밀번호 (서버에 설정한 경우만)</label><input class=\"pw\" id=\"pw\" type=\"password\" value=\"${esc(store.get(\"pw\", \"\"))}\"></div>`;\n}\nfunction readSettings() {\n  return [...document.querySelectorAll(\"#setBody .set-sec[data-i]\")].map((el, i) => {\n    const o = { id: sections[+el.dataset.i]?.id || \"s\" + Date.now() + i };\n    el.querySelectorAll(\"[data-k]\").forEach((inp) => (o[inp.dataset.k] = inp.type === \"checkbox\" ? inp.checked : inp.value.trim()));\n    return o;\n  });\n}\n$(\"#openSet\").onclick = () => { renderSettings(); $(\"#setSheet\").classList.add(\"on\"); };\n$(\"#setBody\").addEventListener(\"click\", (e) => {\n  const box = e.target.closest(\".set-sec[data-i]\");\n  if (e.target.id === \"addSec\") {\n    sections = readSettings();\n    sections.push({ id: \"s\" + Date.now(), title: \"새 섹션\", queries: \"\", mode: \"popular\", sid: \"\", check: \"top3\" });\n    renderSettings(); return;\n  }\n  if (!box) return;\n  const i = +box.dataset.i;\n  if (e.target.dataset.mv) {\n    sections = readSettings();\n    const j = i + +e.target.dataset.mv;\n    if (j >= 0 && j < sections.length) [sections[i], sections[j]] = [sections[j], sections[i]];\n    renderSettings();\n  } else if (e.target.hasAttribute(\"data-rm\")) {\n    sections = readSettings(); sections.splice(i, 1); renderSettings();\n  }\n});\n$(\"#saveSet\").onclick = () => {\n  sections = readSettings().filter((s) => s.title && (s.queries || s.sid));\n  store.set(\"sections\", sections);\n  store.set(\"pw\", $(\"#pw\").value);\n  $(\"#setSheet\").classList.remove(\"on\");\n  if (!sections.find((s) => s.id === active)) active = sections[0]?.id;\n  for (const k in data) delete data[k];\n  marks = {}; saveSel();\n  sections.forEach((s) => load(s, true));\n  render();\n  toast(\"저장했습니다\");\n};\n$(\"#resetSet\").onclick = () => {\n  if (!confirm(\"섹션 설정을 기본값으로 되돌릴까요?\")) return;\n  sections = JSON.parse(JSON.stringify(DEFAULT_SECTIONS)); renderSettings();\n};\n\n// ───── 시작 ─────\ntry { Object.keys(localStorage).filter((k) => /^(sel|marks|since|paste|pskip):/.test(k) && !k.endsWith(todayKey())).forEach((k) => localStorage.removeItem(k)); } catch {}\n// 아침에 처음 열면 붙여넣기 화면부터 (오늘 붙여넣었거나 건너뛰었으면 의원님 탭부터)\nif (!pasted.items.length && !store.get(\"pskip:\" + todayKey(), 0)) active = PASTE;\n$(\"#today\").textContent = todayLabel();\n$(\"#since\").value = toLocalInput(since);\nrender();\nsections.forEach((s) => load(s));\n</script>\n</body>\n</html>\n";

export default makeHandler(INDEX_HTML);
