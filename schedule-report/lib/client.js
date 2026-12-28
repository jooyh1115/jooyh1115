import { parse } from 'node-html-parser';

// 로그인 쿠키를 기억하는 작은 브라우저. 검색 한 번마다 새로 만들고 버린다.
export class Client {
  #jar = new Map();
  pages = []; // 지나온 화면. 일정을 못 읽었을 때 구조 파일을 만드는 데 쓴다

  // send({ url, method, headers, body }) → { status, headers: [[이름, 값]], bytes }. 리다이렉트는 따라가지 않아야 한다.
  constructor(base, send) {
    this.base = new URL(base);
    this.send = send;
  }

  async request(target, { method = 'GET', body, referer } = {}) {
    let url = new URL(target, this.base);
    for (let hop = 0; hop < 10; hop++) {
      // 쿠키와 비밀번호가 다른 사이트로 나가지 않게 한다.
      if (url.hostname !== this.base.hostname) throw new Error(`다른 사이트로 이동하려 해서 멈췄습니다 (${url.hostname})`);
      const headers = { 'user-agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Mobile Safari/537.36' };
      if (this.#jar.size) headers.cookie = [...this.#jar].map(([k, v]) => `${k}=${v}`).join('; ');
      if (referer) headers.referer = String(referer);
      if (body !== undefined) headers['content-type'] = 'application/x-www-form-urlencoded';
      const res = await this.send({ url: url.href, method, headers, body });
      const header = (name) => res.headers.find(([k]) => k.toLowerCase() === name)?.[1];
      for (const [k, line] of res.headers) {
        if (k.toLowerCase() !== 'set-cookie') continue;
        const [, name, value] = line.match(/^\s*([^=;]+)=([^;]*)/) ?? [];
        if (name) this.#jar.set(name.trim(), value);
      }
      if (res.status >= 300 && res.status < 400 && header('location')) {
        referer = url;
        url = new URL(header('location'), url);
        if (res.status !== 307 && res.status !== 308) { method = 'GET'; body = undefined; }
        continue;
      }
      if (res.status !== 200) throw new Error(`일정 사이트가 오류를 돌려줬습니다 (HTTP ${res.status})`);
      const { text, charset } = decode(res.bytes, header('content-type') ?? '');
      const page = { url, charset, html: text, dom: parse(text) };
      this.pages = [...this.pages.slice(-11), page];
      const next = hop < 9 && jumpOf(page);
      if (!next) return page;
      referer = url;
      url = new URL(next, url);
      method = 'GET';
      body = undefined;
    }
    throw new Error('일정 사이트가 계속 다른 주소로 넘깁니다');
  }
}

export function decode(bytes, contentType) {
  const found = contentType.match(/charset=["']?([\w-]+)/i) ?? new TextDecoder('latin1').decode(bytes.subarray(0, 2048)).match(/charset=["']?([\w-]+)/i);
  let charset = /euc-?kr|ks_c_5601|cp949/i.test(found?.[1] ?? '') ? 'euc-kr' : 'utf-8';
  // 문자 집합을 안 적거나 잘못 적은 옛 페이지: UTF-8로 읽히지 않으면 EUC-KR이다. 틀리면 한글 아이디가 깨져 로그인이 안 된다.
  if (charset === 'utf-8') {
    try { new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { charset = 'euc-kr'; }
  }
  return { text: new TextDecoder(charset).decode(bytes), charset };
}

let eucTable;
function eucKr(char) {
  if (!eucTable) {
    eucTable = new Map();
    const decoder = new TextDecoder('euc-kr');
    for (let hi = 0x81; hi <= 0xfe; hi++) {
      for (let lo = 0x41; lo <= 0xfe; lo++) {
        const c = decoder.decode(Uint8Array.of(hi, lo));
        if (c.length === 1 && c !== '\ufffd') eucTable.set(c, [hi, lo]);
      }
    }
  }
  return eucTable.get(char) ?? [0x3f];
}

// 옛 EUC-KR 사이트는 폼 값도 EUC-KR로 받아야 한글 아이디를 알아본다.
export function encodeForm(pairs, charset = 'utf-8') {
  const enc = (s) => [...String(s)].flatMap((c) => (c.codePointAt(0) < 0x80 ? [c.charCodeAt(0)] : charset === 'euc-kr' ? eucKr(c) : [...new TextEncoder().encode(c)]))
    .map((b) => (/[\w.*-]/.test(String.fromCharCode(b)) && b < 0x80 ? String.fromCharCode(b) : b === 0x20 ? '+' : `%${b.toString(16).toUpperCase().padStart(2, '0')}`)).join('');
  return pairs.map(([k, v]) => `${enc(k)}=${enc(v)}`).join('&');
}

// 내용 없이 다른 화면으로 넘기기만 하는 페이지(옛 PHP 사이트의 자바스크립트·메타 이동)
const isBare = (page) => !/<(a|form|input|frame|iframe)\b/i.test(page.html);
function jumpOf(page) {
  if (!isBare(page)) return null;
  const to = page.html.match(/location(?:\.href)?\s*(?:=|\.replace\()\s*(["'])(.*?)\1/)?.[2]
    ?? page.html.match(/http-equiv=["']?refresh[^>]*url=\s*([^"'>\s]+)/i)?.[1];
  return to && !/^javascript:/i.test(to) ? to.replaceAll('&amp;', '&') : null;
}

const typeOf = (i) => (i.getAttribute('type') || 'text').toLowerCase();
const inputsOf = (node) => node.querySelectorAll('input');
export const passwordOf = (dom) => inputsOf(dom).find((i) => typeOf(i) === 'password');
export const textInputOf = (dom) => inputsOf(dom).find((i) => ['text', 'search'].includes(typeOf(i)) && i.getAttribute('name'));

// 브라우저처럼 폼을 보낸다. values: 값을 채울 입력칸 → 값
export function submit(client, page, values) {
  const [first] = values.keys();
  const form = first.closest('form') ?? page.dom.querySelector('form'); // 표와 폼이 어긋나게 겹친 옛 HTML 대비
  const scope = form && [...values.keys()].every((i) => inputsOf(form).includes(i)) ? form : page.dom;
  const pairs = [];
  let pressed = false;
  for (const field of scope.querySelectorAll('input, select')) {
    const name = field.getAttribute('name');
    const type = field.rawTagName.toLowerCase() === 'select' ? 'select' : typeOf(field);
    const value = field.getAttribute('value') ?? '';
    if (values.has(field)) pairs.push([name, values.get(field)]);
    else if (type === 'select' && name) {
      const options = field.querySelectorAll('option');
      const option = options.find((o) => o.hasAttribute('selected')) ?? options[0];
      if (option) pairs.push([name, option.getAttribute('value') ?? option.textContent.trim()]);
    } else if ((type === 'submit' || type === 'image') && !pressed) {
      pressed = true;
      if (type === 'image') pairs.push([name ? `${name}.x` : 'x', '10'], [name ? `${name}.y` : 'y', '10']);
      else if (name) pairs.push([name, value]);
    } else if (name && (['hidden', 'text', 'search'].includes(type) || (type === 'radio' && field.hasAttribute('checked')))) pairs.push([name, value]);
  }
  const action = new URL(form?.getAttribute('action')?.replaceAll('&amp;', '&') || page.url, page.url);
  const body = encodeForm(pairs, page.charset);
  if (form?.getAttribute('method')?.toLowerCase() === 'post') return client.request(action, { method: 'POST', body, referer: page.url });
  action.search = body;
  return client.request(action, { referer: page.url });
}

export class LoginError extends Error {}

export async function login(client, id, password) {
  const page = await client.request(client.base);
  const pw = passwordOf(page.dom);
  const name = textInputOf(page.dom);
  if (!pw || !name) throw new Error('일정 사이트에서 로그인 칸을 찾지 못했습니다');
  const result = await submit(client, page, new Map([[name, id], [pw, password]]));
  if (/로그아웃|logout/i.test(result.html) && !passwordOf(result.dom)) return result;
  // 틀리면 alert()로만 알려 주고 돌려보내는 일이 많다.
  const message = isBare(result) && result.html.match(/alert\(\s*(["'])(.*?)\1/)?.[2];
  const home = await client.request(client.base, { referer: result.url });
  if (!passwordOf(home.dom)) return home;
  // 첫 주소가 로그인한 뒤에도 로그인 화면인 경우
  if (!isBare(result) && !passwordOf(result.dom)) return result;
  throw new LoginError(message ? `사이트 안내: ${message.replaceAll('\\n', ' ')}` : '로그인하지 못했습니다. 아이디와 비밀번호를 확인하세요.');
}
