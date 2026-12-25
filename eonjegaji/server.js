// 언제가지 서버 (선택 사항, 의존성 없음, Node 18+)
// 앱은 정적 파일(public/)만 올려도 동작합니다. 키는 앱의 설정 화면에서 넣으면 폰에 저장됩니다.
// 이 서버는 키를 서버에 두고 싶을 때 씁니다:
//   KAKAO_REST_KEY=... KAKAO_JS_KEY=... ODSAY_KEY=... TMAP_KEY=... node server.js
// 서버 환경변수가 없으면 앱이 보낸 키(요청 헤더)를 씁니다.

const http = require('http');
const fs = require('fs');
const path = require('path');
const Core = require('./public/core.js');

const PORT = process.env.PORT || 3000;
const ENV = {
  kakaoRest: process.env.KAKAO_REST_KEY || '',
  kakaoJs: process.env.KAKAO_JS_KEY || '',
  odsay: process.env.ODSAY_KEY || '',
  tmap: process.env.TMAP_KEY || '',
};

function keysFor(req) {
  const h = (n) => (req.headers[n] || '').toString().trim();
  return { kakaoRest: ENV.kakaoRest || h('x-kakao-rest'), odsay: ENV.odsay || h('x-odsay'), tmap: ENV.tmap || h('x-tmap') };
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)); };
async function body(req) { let s = ''; for await (const c of req) s += c; return s ? JSON.parse(s) : {}; }
const PUB = path.join(__dirname, 'public');

http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  try {
    if (u.pathname.startsWith('/api/')) {
      const P = Core.createLiveProviders(keysFor(req));
      const engine = Core.createEngine(P);
      if (u.pathname === '/api/config') return send(res, 200, { server: true, jsKey: ENV.kakaoJs, serverKeys: { kakaoRest: !!ENV.kakaoRest, kakaoJs: !!ENV.kakaoJs, odsay: !!ENV.odsay, tmap: !!ENV.tmap } });
      if (u.pathname === '/api/search') return send(res, 200, await engine.search(u.searchParams.get('q') || ''));
      if (u.pathname === '/api/reverse') return send(res, 200, { address: await P.reverse({ x: +u.searchParams.get('x'), y: +u.searchParams.get('y') }) });
      if (u.pathname === '/api/test') return send(res, 200, { message: await P.test(u.searchParams.get('key')) });
      if (u.pathname === '/api/departure' && req.method === 'POST') {
        const b = await body(req);
        return send(res, 200, await engine.departureTime(b.origin, b.dest, Core.parseKST(b.arriveBy), +b.bufferMin || 0, b.mode));
      }
      if (u.pathname === '/api/meeting' && req.method === 'POST') {
        const b = await body(req);
        if (!b.origins || b.origins.length < 2) return send(res, 400, { error: '출발지를 2곳 이상 입력하세요.' });
        return send(res, 200, await engine.meetingPoint(b.origins, b.dest, b.arriveBy ? Core.parseKST(b.arriveBy) : null,
          { waitWeight: b.waitWeight, goal: b.goal, mode: b.mode, place: b.place || null }));
      }
      return send(res, 404, { error: 'not found' });
    }
    const f = path.join(PUB, path.normalize(u.pathname === '/' ? '/index.html' : u.pathname));
    if (f.startsWith(PUB) && fs.existsSync(f) && fs.statSync(f).isFile()) {
      res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
      return fs.createReadStream(f).pipe(res);
    }
    send(res, 404, { error: 'not found' });
  } catch (e) {
    console.error(e);
    send(res, 500, { error: e.message });
  }
}).listen(PORT, () => console.log(`언제가지: http://localhost:${PORT}`));
