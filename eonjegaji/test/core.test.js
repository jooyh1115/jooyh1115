const test = require('node:test');
const assert = require('node:assert');
const Core = require('../public/core.js');

const place = (n) => Core.DEMO_PLACES.find((p) => p.name === n);
const arrive = Date.now() + 5 * 3600e3;

// 문서에 나온 응답 모양을 흉내 낸 가짜 API
function fakeFetch({ failCar = () => false } = {}) {
  const calls = [];
  const f = async (url, init) => {
    calls.push(url);
    const u = new URL(url), q = u.searchParams;
    const ok = (o) => ({ ok: true, status: 200, text: async () => JSON.stringify(o) });
    if (u.pathname.includes('category.json')) return ok({ documents: [{ place_name: `역 ${q.get('x')}`, x: q.get('x'), y: q.get('y'), address_name: '주소' }] });
    if (u.pathname.endsWith('directions')) {
      const [x1, y1] = q.get('origin').split(',').map(Number), [x2, y2] = q.get('destination').split(',').map(Number);
      if (failCar(q)) return ok({ routes: [{ result_code: 104, result_msg: '길 없음' }] });
      const d = Core.haversine({ x: x1, y: y1 }, { x: x2, y: y2 });
      return ok({ routes: [{ result_code: 0, summary: { duration: Math.round(d / 8), distance: Math.round(d) },
        sections: q.get('summary') === 'false' ? [{ roads: [{ vertexes: [x1, y1, x2, y2] }] }] : undefined }] });
    }
    if (u.hostname === 'api.odsay.com') return ok({ result: { path: [{ info: { totalTime: 40, totalDistance: 12000 }, subPath: [
      { trafficType: 3, sectionTime: 5 },
      { trafficType: 1, sectionTime: 30, lane: [{ name: '수도권 2호선' }], startName: '가', endName: '나', passStopList: { stations: [{ x: '127.0', y: '37.5' }] } },
      { trafficType: 3, sectionTime: 5 }] }] } });
    if (u.hostname === 'apis.openapi.sk.com') return ok({ features: [{ geometry: { type: 'Point', coordinates: [1, 1] }, properties: { totalTime: 600, totalDistance: 700 } },
      { geometry: { type: 'LineString', coordinates: [[127, 37.5], [127.01, 37.51]] }, properties: {} }] });
    throw new Error('예상 밖 호출 ' + url);
  };
  return Object.assign(f, { calls });
}
const KEYS = { kakaoRest: 'k', odsay: 'o', tmap: 't' };

test('데모: 출발 + 이동 + 여유 = 약속 시각', async () => {
  const r = await Core.createEngine(Core.demoProviders).departureTime(place('홍대입구역'), place('강남역'), arrive, 10, 'car');
  const gap = arrive - 600e3 - (r.departMs + r.durationMin * 60e3);
  assert.ok(Math.abs(gap) < 3 * 60e3, `오차 ${gap}`);
});

test('자동차: 미래 운행 API를 한국시간 12자리로 부르고 경로를 읽는다', async () => {
  const f = fakeFetch();
  const r = await Core.createEngine(Core.createLiveProviders(KEYS, f)).departureTime(place('서울역'), place('잠실역'), arrive, 0, 'car');
  assert.ok(f.calls.every((u) => u.includes('/v1/future/directions') && /departure_time=\d{12}$/.test(u)));
  assert.equal(r.path.length, 2);
  assert.equal(r.live, true);
});

test('대중교통·도보 응답 해석', async () => {
  const P = Core.createLiveProviders(KEYS, fakeFetch());
  const t = await P.route(place('서울역'), place('판교역'), null, true, 'transit');
  assert.equal(t.duration, 2400);
  assert.deepEqual(t.steps.map((s) => s.type), ['walk', 'subway', 'walk']);
  const w = await P.route(place('서울역'), place('시청역'), null, true, 'walk');
  assert.equal(w.duration, 600);
  assert.equal(w.path.length, 2);
});

test('만남지점: 일부 후보의 길이 없어도 나머지로 추천한다', async () => {
  const origins = [{ ...place('신촌역'), label: '나' }, { ...place('노원역'), label: '친구' }];
  const dest = place('수원역');
  let bad = null;
  // 첫 번째로 조회되는 후보로 가는 길만 계속 실패시킨다
  const failCar = (q) => {
    const d = q.get('destination');
    if (!d.startsWith(String(dest.x)) && !bad) bad = d;
    return d === bad;
  };
  const eng = Core.createEngine(Core.createLiveProviders({ kakaoRest: 'k' }, fakeFetch({ failCar })));
  const r = await eng.meetingPoint(origins, dest, arrive, { goal: 'together' });
  assert.ok(bad);
  assert.equal(r.results.length, 3);
  assert.ok(r.results.every((x) => `${x.place.x},${x.place.y}` !== bad));
});

test('만남지점: 모든 후보가 실패하면 원래 오류를 알린다', async () => {
  const dest = place('의정부역');
  const failCar = (q) => !q.get('destination').startsWith(String(dest.x));
  const eng = Core.createEngine(Core.createLiveProviders({ kakaoRest: 'k' }, fakeFetch({ failCar })));
  await assert.rejects(eng.meetingPoint([place('사당역'), place('합정역')], dest, arrive, {}), /자동차 경로/);
});

test('ODsay 키의 특수문자를 한 번만 인코딩한다', async () => {
  for (const odsay of ['a+b/c=', 'a%2Bb%2Fc%3D']) {
    const f = fakeFetch();
    await Core.createLiveProviders({ odsay }, f).test('odsay');
    assert.ok(f.calls[0].endsWith('apiKey=a%2Bb%2Fc%3D'), f.calls[0]);
  }
});

test('TMAP이 막히면 도보는 추정치로 계산하고, 연결 확인은 오류를 알린다', async () => {
  const f = async () => ({ ok: false, status: 403, text: async () => '{"error":{"code":"INVALID_API_KEY","message":"Forbidden"}}' });
  const P = Core.createLiveProviders({ tmap: 't' }, f);
  const r = await Core.createEngine(P).departureTime(place('안국역'), place('광화문역'), arrive, 0, 'walk');
  assert.ok(r.durationMin > 5);
  assert.equal(r.live, false);
  await assert.rejects(P.test('tmap'), /403 INVALID_API_KEY Forbidden/);
});

test('앱, core.js, version.json의 버전이 같다', () => {
  const fs = require('node:fs'), dir = __dirname + '/../public/';
  const { version, notes } = JSON.parse(fs.readFileSync(dir + 'version.json', 'utf8'));
  const html = fs.readFileSync(dir + 'index.html', 'utf8');
  assert.ok(html.includes(`APP_VERSION = '${version}'`));
  assert.ok(html.includes(`core.js?v=${version}"`));
  assert.ok(notes.length);
});
