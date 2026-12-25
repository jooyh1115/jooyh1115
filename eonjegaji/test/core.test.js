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

// 도로망: 북쪽(N)과 서쪽(W)에서 온 길이 J에서 합쳐져 남쪽 목적지 D로 간다. RS는 D 방향, RN은 반대 방향 휴게소
function roadWorld() {
  const at = (x, y) => ({ x: 127 + x / 88.4, y: 37.3 + y / 111.2 }); // km
  const N = { N: at(0, 50), W: at(-14, 24), J: at(0, 15), RS: at(0, 11), RN: at(0.05, 11), D: at(0, 0), SW: at(-13, 23), SN: at(0, 40), RNx: at(0, 2) };
  const E = [['N', 'SN', 10], ['SN', 'J', 25], ['W', 'SW', 2], ['SW', 'J', 16], ['J', 'RS', 4], ['RS', 'RNx', 9], ['J', 'RNx', 13], ['RNx', 'D', 2], ['RNx', 'RN', 9], ['RN', 'J', 4], ['J', 'SN', 25], ['SN', 'N', 10], ['J', 'SW', 16], ['SW', 'W', 2], ['D', 'RNx', 2], ['RNx', 'J', 13]];
  const id = (p) => Object.keys(N).reduce((b, k) => (Core.haversine(p, N[k]) < Core.haversine(p, N[b]) ? k : b));
  const go = (a, b) => {
    const dist = { [a]: 0 }, prev = {}, todo = new Set(Object.keys(N));
    while (todo.size) {
      const u = [...todo].reduce((m, k) => ((dist[k] ?? 1e9) < (dist[m] ?? 1e9) ? k : m)); todo.delete(u);
      for (const [x, y, w] of E) if (x === u && (dist[u] ?? 1e9) + w < (dist[y] ?? 1e9)) { dist[y] = dist[u] + w; prev[y] = u; }
    }
    const path = [b]; while (path[0] !== a) path.unshift(prev[path[0]]);
    return { min: dist[b], path };
  };
  const places = [['서쪽역', 'SW'], ['북쪽역', 'SN'], ['분기점역', 'J'], ['휴게소 남쪽방향', 'RS', true], ['휴게소 북쪽방향', 'RN', true]].map(([name, k, rest]) => ({ name, ...N[k], address: '', rest }));
  const P = {
    live: { car: true, transit: true, walk: true }, search: async () => [],
    nearby: async (p, allCar) => places.filter((q) => Core.haversine(p, q) < 4000 && (allCar || !q.rest)),
    route: async (a, b) => { const r = go(id(a), id(b)); return { duration: r.min * 60, distance: r.min * 1000, path: r.path.map((k) => [N[k].x, N[k].y]) }; },
  };
  return { P, N, places };
}

test('찾아주기: 가는 길이 겹치는 곳을 고르고 한 사람도 돌아가지 않게 한다', async () => {
  const { P, N } = roadWorld();
  for (const goal of ['together', 'fast']) for (const when of [arrive, null]) {
    const r = await Core.createEngine(P).meetingPoint([{ ...N.N, label: '북' }, { ...N.W, label: '서' }], N.D, when, { goal });
    assert.equal(r.results[0].place.name, '분기점역');
    assert.equal(r.results[0].maxDetourMin, 0);
    assert.equal(r.results[0].extraMin, 0);
    assert.equal(r.results[1].place.name, '휴게소 남쪽방향'); // 반대 방향 휴게소보다 앞
  }
});

test('직접 정하기: 정한 장소의 시각이 서로 맞아떨어진다', async () => {
  const { P, N, places } = roadWorld();
  const r = await Core.createEngine(P).meetingPoint([{ ...N.N, label: '북' }, { ...N.W, label: '서' }], N.D, arrive, { goal: 'together', place: places[3] });
  assert.equal(r.manual, true);
  assert.equal(r.results.length, 1);
  const s = r.results[0];
  assert.deepEqual(s.people.map((p) => p.toMeetMin), [39, 22]);
  assert.equal(s.toDestMin, 11);
  assert.equal(s.meetAt, Core.fmtKST(arrive - 11 * 60e3));
  assert.equal(s.people[0].departAt, Core.fmtKST(arrive - 50 * 60e3));
});

test('카카오 후보: 휴게소 본체만 고르고 상·하행을 모두 남긴다', async () => {
  const names = [['의왕휴게소 의왕방향', '교통'], ['의왕휴게소 봉담방향', '교통'], ['의왕휴게소 봉담방향 주유소', '교통'], ['시골휴게소', '음식점 > 한식'], ['화성휴게소(목포방향)', '교통'], ['휴게소식당', '음식점']];
  const f = async (url) => ({ ok: true, status: 200, text: async () => JSON.stringify({ documents: url.includes('keyword') ? names.map(([place_name, category_name]) => ({ place_name, category_name, x: '127', y: '37.3' })) : [] }) });
  const P = Core.createLiveProviders({ kakaoRest: 'k' }, f);
  assert.deepEqual((await P.nearby({ x: 127, y: 37.3 }, true)).map((p) => p.name), ['의왕휴게소 의왕방향', '의왕휴게소 봉담방향', '화성휴게소(목포방향)']);
});

test('찾아주기: 목적지 코앞이 아니라 함께 갈 구간이 있는 곳을 고른다', async () => {
  const origins = [{ x: 126.9148, y: 37.5313, label: '국회' }, { x: 127.0716, y: 37.7487, label: '의정부' }], dest = { x: 126.951, y: 37.268 };
  const r = await Core.createEngine(Core.demoProviders).meetingPoint(origins, dest, Core.parseKST('2027-01-04T14:00'), { goal: 'together' });
  const s = r.results[0];
  assert.ok(s.toDestMin >= 20, `함께 ${s.toDestMin}분`);
  assert.ok(s.maxDetourMin <= 12, `최대 +${s.maxDetourMin}분`);
});

test('ODsay 한도를 넘으면 추정치로 계속하고, 더 부르지 않는다', async () => {
  let n = 0;
  const base = fakeFetch();
  const f = async (url, init) => {
    if (!url.includes('odsay')) return base(url, init);
    n++; return { ok: true, status: 200, text: async () => '{"error":[{"code":"500","message":"Daily quota exceeded"}]}' };
  };
  const E = Core.createEngine(Core.createLiveProviders(KEYS, f));
  const r = await E.departureTime(place('노원역'), place('사당역'), arrive, 0, 'transit');
  assert.equal(r.limited, true);
  assert.ok(r.durationMin > 20);
  const m = await E.meetingPoint([{ ...place('노원역'), mode: 'transit' }, { ...place('합정역'), mode: 'car' }], place('수원역'), arrive, { goal: 'fast' });
  assert.equal(m.limited, true);
  assert.ok(m.results.length);
  assert.equal(n, 1);
});
