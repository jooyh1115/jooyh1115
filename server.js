import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { cached, get, getText, mapLimit } from './lib/http.js';
import { isPlaylist, proxyPath, rewritePlaylist, verify } from './lib/hls.js';
import { findStream, resolveStream } from './lib/resolve.js';
import { fetchLive } from './lib/youtube.js';

const MIN = 60_000;
const load = (name) => JSON.parse(readFileSync(new URL(`./data/${name}.json`, import.meta.url)));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};
const STATIC = Object.fromEntries(['index.html', 'app.js', 'schedule.js', 'style.css', 'icon.svg', 'manifest.webmanifest', 'changes.json']
  .map((f) => [`/${f}`, new URL(`./public/${f}`, import.meta.url)]));
STATIC['/'] = STATIC['/index.html'];
const FONT = /^\/vendor\/pretendard\/((?:woff2-dynamic-subset\/)?[\w.-]+\.(?:css|woff2))$/;
STATIC['/vendor/hls.js'] = new URL('./node_modules/hls.js/dist/hls.min.js', import.meta.url);

export function createApp({ streams = load('streams'), visual = load('visual'), bora = load('bora'), stations = load('stations'), schedules = load('schedules'), live = fetchLive } = {}) {
  const byId = new Map([...streams, ...bora].map((s) => [s.id, s]));

  // 방송 중이 아니면 주소가 없거나 재생목록이 404를 돌려준다.
  async function boraLive(b) {
    const url = await findStream(b);
    if (!url) return [];
    const res = await get(url, { timeout: 8_000 });
    await res.body?.cancel();
    if (res.status >= 500) throw new Error(`HTTP ${res.status}`);
    return res.ok ? [{ id: b.id, title: '방송사 공식 영상. 스튜디오를 비추지 않을 때는 대기 화면이 나옵니다.', hls: true }] : [];
  }

  const getLive = cached(3 * MIN, () => mapLimit([...bora, ...visual], 8, async ({ url, resolver, key, ...v }) => {
    try {
      return { ...v, videos: await (v.channel ? live(v.channel) : boraLive({ ...v, url, resolver, key })) };
    } catch (e) {
      return { ...v, videos: [], error: e.message }; // '방송 없음'과 '확인 실패'를 화면에서 구분한다
    }
  }));

  const getHealth = cached(5 * MIN, async () => Object.fromEntries(await mapLimit(streams, 8, async (s) => {
    try {
      const res = await get(await resolveStream(s), { timeout: 8_000 });
      await res.body?.cancel();
      return [s.id, res.ok];
    } catch {
      return [s.id, false];
    }
  })));

  // 편성표 원문. 해석은 화면(public/schedule.js)이 한다.
  const scheduleCaches = new Map(schedules.map((s) => [s.id, cached((s.minutes ?? 180) * MIN, (url) => getText(url, { timeout: 15_000 }))]));
  function getSchedule(id, ymd) {
    const s = schedules.find((x) => x.id === id);
    const parts = ymd?.match(/^(\d{4})(\d\d)(\d\d)$/);
    if (!s || !parts) return null;
    const url = s.url.replaceAll('{ymd}', ymd).replace('{y}', parts[1]).replace('{m}', Number(parts[2])).replace('{d}', Number(parts[3]));
    return scheduleCaches.get(id)(url);
  }

  async function proxy(req, res, query) {
    const url = query.get('u');
    if (!verify(url, query.get('s'))) return send(res, 403, { error: '허용되지 않은 주소입니다' });
    const abort = new AbortController();
    res.on('close', () => abort.abort());
    // 재생목록은 10초면 충분하지만 끝없이 이어지는 AAC·MP3 스트림은 끊으면 안 된다.
    const timer = setTimeout(() => abort.abort(), 10_000);
    const headers = req.headers.range ? { range: req.headers.range } : {};
    const up = await get(url, { timeout: 24 * 60 * MIN, headers, signal: abort.signal });
    const type = up.headers.get('content-type') ?? 'application/octet-stream';
    if (up.ok && isPlaylist(up.url, type)) {
      const body = rewritePlaylist(await up.text(), up.url);
      clearTimeout(timer);
      res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl', 'cache-control': 'no-store' });
      return res.end(body);
    }
    clearTimeout(timer);
    const out = { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
    if (up.headers.has('content-range')) out['content-range'] = up.headers.get('content-range');
    res.writeHead(up.status, out);
    if (!up.body) return res.end();
    await pipeline(Readable.fromWeb(up.body), res);
  }

  async function route(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'GET만 지원합니다' });
    const { pathname, searchParams } = new URL(req.url, 'http://localhost');
    if (pathname === '/api/channels') {
      return send(res, 200, {
        streams: streams.map(({ url, resolver, key, ...s }) => s), stations, visualCount: visual.length + bora.length,
      });
    }
    if (pathname === '/api/live') return send(res, 200, await getLive('all'));
    if (pathname === '/api/health') return send(res, 200, await getHealth('all'));
    if (pathname.startsWith('/api/schedule/')) {
      const [id, ymd] = pathname.slice('/api/schedule/'.length).split('/');
      const text = await getSchedule(id, ymd);
      if (text === null) return send(res, 404, { error: '없는 편성표입니다' });
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
      return res.end(text);
    }
    if (pathname.startsWith('/api/play/')) {
      const station = byId.get(pathname.slice('/api/play/'.length));
      if (!station) return send(res, 404, { error: '없는 채널입니다' });
      const url = await resolveStream(station);
      return send(res, 200, { src: proxyPath(url), hls: isPlaylist(url) });
    }
    if (pathname === '/hls') return proxy(req, res, searchParams);
    const font = pathname.match(FONT)?.[1];
    if (font) {
      const body = await readFile(new URL(`./node_modules/pretendard/dist/web/variable/${font}`, import.meta.url)).catch(() => null);
      if (!body) return send(res, 404, { error: '없는 파일입니다' });
      res.writeHead(200, { 'content-type': TYPES[extname(font)], 'cache-control': 'max-age=604800' });
      return res.end(body);
    }
    const file = STATIC[pathname];
    if (!file) return send(res, 404, { error: '없는 페이지입니다' });
    res.writeHead(200, { 'content-type': TYPES[extname(file.pathname)], 'cache-control': 'no-cache' });
    res.end(await readFile(file));
  }

  return createServer((req, res) => {
    route(req, res).catch((e) => {
      if (res.headersSent || res.destroyed) return res.destroy();
      send(res, 502, { error: `방송사 서버에 연결하지 못했습니다 (${e.cause?.code ?? e.message})` });
    });
  });
}

function send(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const port = Number(process.env.PORT ?? 5173);
  const host = process.env.HOST ?? '127.0.0.1';
  createApp().listen(port, host, () => console.log(`보이는 모디오: http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`));
}
