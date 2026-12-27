import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createApp } from '../server.js';
import { proxyPath, rewritePlaylist, verify } from '../lib/hls.js';
import { parseFirstUrl, parseKbs, parseKbsBora, parseSbsBora } from '../lib/resolve.js';
import { parseEmbeddable, parseLive } from '../lib/youtube.js';

let upstream, app, base, up;
const listen = async (s) => { s.listen(0, '127.0.0.1'); await once(s, 'listening'); return `http://127.0.0.1:${s.address().port}`; };

before(async () => {
  upstream = createServer((req, res) => {
    if (req.url === '/moved.m3u8') return res.writeHead(302, { location: '/live/a/list.m3u8' }).end();
    if (req.url === '/live/a/list.m3u8') return res.writeHead(200, { 'content-type': 'audio/mpegurl' }).end('#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="k.key"\n#EXTINF:4,\nseg1.aac?t=1\n');
    if (req.url === '/live/a/seg1.aac?t=1') return res.writeHead(200, { 'content-type': 'audio/aac' }).end('AUDIO');
    res.writeHead(404).end();
  });
  up = await listen(upstream);
  app = createApp({
    streams: [{ id: 'ok', name: 'OK', url: `${up}/moved.m3u8` }, { id: 'bad', name: 'BAD', url: `${up}/none.m3u8` }],
    bora: [{ id: 'v-on', name: 'V', url: `${up}/moved.m3u8` }, { id: 'v-off', name: 'W', url: `${up}/none.m3u8` }],
    visual: [{ name: 'A', channel: 'a' }, { name: 'B', channel: 'b' }],
    live: async (c) => { if (c === 'b') throw new Error('boom'); return [{ id: 'x', title: 't' }]; },
  });
  base = await listen(app);
});
after(() => { for (const s of [app, upstream]) { s.closeAllConnections(); s.close(); } });

test('채널 재생: 리다이렉트된 재생목록의 조각까지 중계된다', async () => {
  const { src, hls } = await (await fetch(`${base}/api/play/ok`)).json();
  assert.equal(hls, true);
  const list = await (await fetch(base + src)).text();
  const seg = list.split('\n').find((l) => l.startsWith('/hls'));
  assert.equal(await (await fetch(base + seg)).text(), 'AUDIO');
  assert.match(list, /URI="\/hls\?u=[^"]*k\.key/);
});

test('서명 없는 주소는 중계하지 않는다', async () => {
  assert.equal((await fetch(`${base}/hls?u=${encodeURIComponent(up + '/live/a/list.m3u8')}&s=x`)).status, 403);
  const q = new URL(proxyPath('https://a.kr/x'), base).searchParams;
  assert.equal(verify('https://a.kr/x', q.get('s')), true);
  assert.equal(verify('https://a.kr/y', q.get('s')), false);
});

test('상태 확인과 생방송 조회는 일부 실패를 구분해 돌려준다', async () => {
  assert.deepEqual(await (await fetch(`${base}/api/health`)).json(), { ok: true, bad: false });
  const live = await (await fetch(`${base}/api/live`)).json();
  assert.deepEqual(live.map((c) => c.videos.length), [1, 0, 1, 0]);
  assert.equal(live[0].videos[0].id, 'v-on');
  assert.equal(live[0].url, undefined);
  assert.equal(live[1].error, undefined);
  assert.equal(live[3].error, 'boom');
});

test('채널 목록에 내부 주소가 노출되지 않고, 없는 경로는 404', async () => {
  const { streams, stations } = await (await fetch(`${base}/api/channels`)).json();
  assert.equal(streams[0].url, undefined);
  assert.equal(stations.length, 205);
  assert.equal((await fetch(`${base}/../package.json`)).status, 404);
  assert.equal((await fetch(`${base}/api/play/zzz`)).status, 404);
});

test('절대·상대 주소 재작성', () => {
  const out = rewritePlaylist('#EXTM3U\n../b/1.ts\nhttps://c.kr/2.ts', 'https://a.kr/x/y/l.m3u8');
  assert.match(out, /a\.kr%2Fx%2Fb%2F1\.ts/);
  assert.match(out, /c\.kr%2F2\.ts/);
});

test('방송사 응답 해석', () => {
  assert.equal(parseKbs('{"channel_item":[{"media_type":"tv","service_url":"t"},{"media_type":"radio","service_url":"r"}]}'), 'r');
  assert.equal(parseKbs('{}'), undefined);
  assert.equal(parseKbsBora('{"channel_item":[{"media_type":"bora","service_url":"b"}]}'), 'b');
  const sbs = (yn) => JSON.stringify({ onair: { info: { onair_yn: yn }, source: { mediasource: {}, mediasourcelist: [{ mediaurl: 'm' }] } } });
  assert.equal(parseSbsBora(sbs('Y')), 'm');
  assert.equal(parseSbsBora(sbs('N')), undefined);
  assert.equal(parseFirstUrl('cb({"AACLiveURL":"https:\\/\\/a.kr\\/l.m3u8?x=1&y=2"})'), 'https://a.kr/l.m3u8?x=1&y=2');
  assert.equal(parseFirstUrl('error'), undefined);
});

test('유튜브: 라이브 배지가 있는 영상만 고른다', () => {
  const v = (id, style) => ({ lockupViewModel: { contentId: id, contentImage: { badgeStyle: style }, metadata: { lockupMetadataViewModel: { title: { content: id } } } } });
  const data = { a: [v('aaaaaaaaaaa', 'THUMBNAIL_OVERLAY_BADGE_STYLE_LIVE'), v('bbbbbbbbbbb', 'THUMBNAIL_OVERLAY_BADGE_STYLE_DEFAULT')] };
  assert.deepEqual(parseLive(`<script>var ytInitialData = ${JSON.stringify(data)};</script>`), [{ id: 'aaaaaaaaaaa', title: 'aaaaaaaaaaa' }]);
  assert.throws(() => parseLive('<html>'));
});

test('데이터: ID 중복이 없고 방송국 번호가 실제로 존재한다', () => {
  const read = (n) => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
  const streams = read('streams'), nos = new Set(read('stations').map((s) => s.no));
  assert.equal(new Set(streams.map((s) => s.id)).size, streams.length);
  for (const s of streams) if (s.no) assert.ok(nos.has(s.no), s.id);
  const ch = read('visual').map((v) => v.channel);
  assert.equal(new Set(ch).size, ch.length);
});

test('유튜브: 다른 앱에서 재생이 막힌 영상을 가려낸다', () => {
  assert.equal(parseEmbeddable('"{\\"previewPlayabilityStatus\\":{\\"status\\":\\"UNPLAYABLE\\"'), false);
  assert.equal(parseEmbeddable('"{\\"previewPlayabilityStatus\\":{\\"status\\":\\"OK\\"'), true);
});
