import { parse } from 'node-html-parser';

// 로그인 쿠키를 기억하는 작은 브라우저. 검색 한 번마다 새로 만들고 버린다.
export class Client {
  #jar = new Map();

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
      return { url, charset, html: text, dom: parse(text) };
    }
    throw new Error('일정 사이트가 계속 다른 주소로 넘깁니다');
  }
}

export function decode(bytes, contentType) {
  const found = contentType.match(/charset=["']?([\w-]+)/i) ?? new TextDecoder('latin1').decode(bytes.subarray(0, 2048)).match(/charset=["']?([\w-]+)/i);
  const charset = /euc-?kr|ks_c_5601|cp949/i.test(found?.[1] ?? '') ? 'euc-kr' : 'utf-8';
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

const passwordOf = (dom) => dom.querySelectorAll('input').find((i) => i.getAttribute('type')?.toLowerCase() === 'password');

export class LoginError extends Error {}

export async function login(client, id, password) {
  const page = await client.request(client.base);
  const pw = passwordOf(page.dom);
  if (!pw) throw new Error('일정 사이트에서 로그인 칸을 찾지 못했습니다');
  const form = pw.closest('form');
  if (!form) throw new Error('로그인 방식을 알 수 없습니다 (폼 없음)');
  const pairs = [];
  let idDone = false;
  for (const input of form.querySelectorAll('input, select')) {
    const name = input.getAttribute('name');
    const type = (input.getAttribute('type') ?? 'text').toLowerCase();
    if (!name) continue;
    if (input === pw) pairs.push([name, password]);
    else if (!idDone && ['text', 'email', 'tel'].includes(type)) { pairs.push([name, id]); idDone = true; }
    else if (type === 'hidden') pairs.push([name, input.getAttribute('value') ?? '']);
  }
  if (!idDone) throw new Error('일정 사이트에서 아이디 칸을 찾지 못했습니다');
  const action = new URL(form.getAttribute('action') || page.url, page.url);
  let result;
  if ((form.getAttribute('method') ?? 'get').toLowerCase() === 'post') {
    result = await client.request(action, { method: 'POST', body: encodeForm(pairs, page.charset), referer: page.url });
  } else {
    action.search = encodeForm(pairs, page.charset);
    result = await client.request(action, { referer: page.url });
  }
  // 옛 PHP 사이트는 결과를 alert()로만 알려 주는 일이 많다.
  const message = result.html.match(/alert\(\s*(["'])(.*?)\1/)?.[2];
  const next = !message && result.html.match(/location(?:\.href)?\s*(?:=|\.replace\()\s*(["'])(.*?)\1/)?.[2];
  if (next) result = await client.request(new URL(next, result.url), { referer: result.url });
  if (!message && !passwordOf(result.dom)) return result;
  const home = await client.request(client.base, { referer: result.url });
  if (passwordOf(home.dom)) throw new LoginError(message || '아이디나 비밀번호가 맞지 않습니다');
  return home;
}
