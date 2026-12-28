import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { Client, LoginError, login } from './lib/client.js';
import { search } from './lib/search.js';
import { collect, structure } from './lib/site.js';

const SITE = process.env.SITE_URL ?? 'http://citizenyty.nayana.kr/m/';
const STATIC = {
  '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'],
};

class InputError extends Error {}

async function readJson(req) {
  // JSON만 받아 다른 웹페이지가 몰래 보내는 폼 요청을 막는다.
  if (!req.headers['content-type']?.startsWith('application/json')) throw new InputError('잘못된 요청입니다');
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 10_000) throw new InputError('요청이 너무 큽니다');
  }
  try { return JSON.parse(body) ?? {}; } catch { throw new InputError('잘못된 요청입니다'); }
}

const isDay = (s) => /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s));

export function createApp({ site = SITE } = {}) {
  async function signIn({ id, password }) {
    if (typeof id !== 'string' || !id.trim() || typeof password !== 'string' || !password) throw new InputError('아이디와 비밀번호를 입력하세요');
    const client = new Client(site);
    return [client, await login(client, id.trim(), password)];
  }

  async function handleSearch(q) {
    const keywords = (Array.isArray(q.keywords) ? q.keywords : []).filter((k) => typeof k === 'string' && k.trim()).slice(0, 3);
    if (!keywords.length) throw new InputError('키워드를 하나 이상 입력하세요');
    if (!isDay(q.from) || !isDay(q.to) || q.from > q.to) throw new InputError('기간을 확인하세요');
    if (Date.parse(q.to) - Date.parse(q.from) > 5 * 366 * 86_400_000) throw new InputError('기간은 5년까지 고를 수 있습니다');
    const { records, ...info } = await collect(...await signIn(q), q);
    return { ...info, total: records.length, records: search(records, keywords, q.mode === 'and' ? 'and' : 'or') };
  }

  async function route(req, res) {
    const { pathname } = new URL(req.url, 'http://localhost');
    if (req.method === 'POST' && pathname === '/api/search') return send(res, 200, await handleSearch(await readJson(req)));
    if (req.method === 'POST' && pathname === '/api/structure') return send(res, 200, { text: await structure(...await signIn(await readJson(req))) });
    const file = req.method === 'GET' && STATIC[pathname];
    if (!file) return send(res, 404, { error: '없는 페이지입니다' });
    res.writeHead(200, { 'content-type': `${file[1]}; charset=utf-8`, 'cache-control': 'no-cache' });
    res.end(await readFile(new URL(`./public/${file[0]}`, import.meta.url)));
  }

  return createServer((req, res) => {
    route(req, res).catch((e) => {
      const status = e instanceof InputError ? 400 : e instanceof LoginError ? 401 : 502;
      const network = e.cause?.code ?? (e.name === 'TimeoutError' ? '시간 초과' : '');
      send(res, status, { error: network ? `일정 사이트에 연결하지 못했습니다 (${network})` : e.message });
    });
  });
}

function send(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const port = Number(process.env.PORT ?? 5174);
  const host = process.env.HOST ?? '127.0.0.1';
  createApp().listen(port, host, () => console.log(`일정 보고서: http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`));
}
