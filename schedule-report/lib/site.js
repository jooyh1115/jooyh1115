import { passwordOf, submit, textInputOf } from './client.js';
import { linesOf, looksLikeResults, parseResults } from './parse.js';

const squash = (s) => s.replace(/&nbsp;|[\s\u00a0▶▼◀►]/g, '');
const labelOf = (node) => squash([node.textContent, ...[node, ...node.querySelectorAll('img')].flatMap((n) => [n.getAttribute('alt'), n.getAttribute('title')])].filter(Boolean).join(''));
// 일정검색 화면으로 가는 길. 이 이름의 메뉴만 열므로 글을 고치거나 지울 일이 없다.
const ROUTE = [[/^일정검색/, 0], [/^PC버전/i, 2], [/^후보일정/, 3]];

function targetOf(node) {
  const href = (node.getAttribute('href') ?? '').trim();
  if (href && !/^(#|javascript:)/i.test(href)) return href.replaceAll('&amp;', '&');
  const code = `${href} ${node.getAttribute('onclick') ?? ''}`;
  return code.match(/["']([^"']*(?:\.(?:php|html?|asp|jsp)|\/|\?)[^"']*)["']/)?.[1]?.replaceAll('&amp;', '&');
}

function nextPages(page) {
  const out = page.dom.querySelectorAll('frame, iframe').map((f) => [1, f.getAttribute('src')]);
  for (const node of page.dom.querySelectorAll('a, area, [onclick]')) {
    const own = labelOf(node);
    const near = own || (node.parentNode ? squash(node.parentNode.textContent) : ''); // 그림만 링크이고 글자는 옆에 있는 메뉴
    const rank = ROUTE.find(([re]) => near.length <= 14 && re.test(near))?.[1];
    if (rank !== undefined) out.push([rank, targetOf(node)]);
  }
  return out.filter(([, to]) => to && !/logout|del/i.test(to));
}

export async function openSearch(client, home) {
  const queue = [[4, new URL('/', client.base).href]];
  const seen = new Set();
  let page = home;
  for (let n = 0; n < 15; n++) {
    seen.add(page.url.href);
    if (!passwordOf(page.dom)) {
      if (textInputOf(page.dom) && /검색할내용/.test(squash(linesOf(page.html).join('')))) return page;
      for (const [rank, to] of nextPages(page)) {
        const url = new URL(to, page.url);
        if (url.hostname === client.base.hostname && /^https?:$/.test(url.protocol)) queue.push([rank, url.href, page.url]);
      }
    }
    let next;
    do {
      queue.sort((a, b) => a[0] - b[0]);
      next = queue.shift();
    } while (next && seen.has(next[1]));
    if (!next) break;
    seen.add(next[1]);
    page = await client.request(next[1], { referer: next[2] ?? home.url });
  }
  throw new UnreadableError('로그인했지만 일정검색 화면을 찾지 못했습니다.');
}

export class UnreadableError extends Error {}

const keyOf = (r) => JSON.stringify([r.date, r.content, r.place, r.note]);

// 사이트의 일정검색을 단어마다 한 번씩 쓰고 겹치는 일정은 하나로 합친다.
export async function find(client, searchPage, words, { from = '', to = '' } = {}) {
  const found = new Map();
  for (const word of words) {
    const page = await submit(client, searchPage, new Map([[textInputOf(searchPage.dom), word]]));
    if (passwordOf(page.dom)) throw new Error('로그인이 풀렸습니다. 비밀번호를 넣고 다시 불러오세요.');
    const records = parseResults(page.html);
    if (!records.length && looksLikeResults(page.html)) throw new UnreadableError('검색은 됐지만 일정을 읽지 못했습니다.');
    for (const r of records) found.set(keyOf(r), r);
  }
  return [...found.values()]
    .filter((r) => (!from || r.day >= from) && (!to || r.day <= to))
    .sort((a, b) => b.date.localeCompare(a.date)); // 최근 일정부터
}

const norm = (s) => s.toLowerCase().replace(/\s+/g, '');
export const hasAll = (r, words) => {
  const text = [r.content, r.place, r.note, r.person].map(norm);
  return words.every((w) => text.some((t) => t.includes(norm(w))));
};

const PLAIN = /^(후보일정|일정검색|일정내용|검색할 ?내용|검색|목록으로|PC버전|모바일버전|로그아웃|등록자 ?:?|외부행사|미정|확정|검토중|보류|참고|취소|\(넓게\))$/;
const hide = (s) => s.replace(/[가-힣ㄱ-ㆎ一-鿿]/g, '가').replace(/\d/g, '0');
const hideText = (s) => (PLAIN.test(s.trim()) ? s : hide(s).replace(/[a-z]/gi, 'a'));
const hideCode = (s) => hide(s.replace(/%[0-9a-f]{2}/gi, '%'));

// 화면의 뼈대만 남기고 글자는 '가', 숫자는 '0'으로 가린다.
export function outline(node) {
  if (node.nodeType === 3) return hideText(node.rawText);
  if (node.nodeType !== 1) return '';
  const tag = node.rawTagName?.toLowerCase();
  if (tag === 'style') return '';
  const inner = tag === 'script' ? hideCode(node.innerHTML) : node.childNodes.map(outline).join('');
  if (!tag) return inner;
  const attrs = Object.entries(node.attributes)
    .filter(([k]) => /^(id|class|name|type|method|action|href|src|alt|onclick|onsubmit|colspan|rowspan)$/i.test(k))
    .map(([k, v]) => ` ${k}="${(k === 'alt' ? hideText(v) : hideCode(v)).replaceAll('"', "'")}"`).join('');
  return `<${tag}${attrs}>${inner}</${tag}>`;
}

export const structure = (client) => client.pages
  .map((p) => `===== ${hideCode(p.url.pathname)} [${[...p.url.searchParams.keys()].join(', ')}] (${p.charset})\n${outline(p.dom).slice(0, 60_000)}`).join('\n\n');
