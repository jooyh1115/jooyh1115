// 언제가지 핵심 로직 (브라우저와 Node 서버가 함께 씀)
// - 출발시간 계산, 만남지점 탐색 알고리즘
// - 데모용 장소 목록과 이동시간 추정 (API 키가 없을 때)
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Core = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const KST = 9 * 3600 * 1000;
  const MODES = { car: '자동차', transit: '대중교통', walk: '도보' };

  const parseKST = (s) => Date.parse(s.length === 16 ? s + ':00+09:00' : s);
  const fmtKST = (ms) => {
    const d = new Date(ms + KST), p = (n) => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
  };
  function haversine(a, b) {
    const R = 6371000, r = Math.PI / 180;
    const dLat = (b.y - a.y) * r, dLng = (b.x - a.x) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.y * r) * Math.cos(b.y * r) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  async function pool(items, limit, fn) {
    const out = new Array(items.length);
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); }
    }));
    return out;
  }

  // ---------------------------------------------------------------- 데모 데이터
  const DEMO_PLACES = [
    ['강남역', 127.0276, 37.4979], ['홍대입구역', 126.9237, 37.5572], ['서울역', 126.9707, 37.5547],
    ['잠실역', 127.1001, 37.5133], ['여의도역', 126.9244, 37.5216], ['신촌역', 126.9368, 37.5551],
    ['건대입구역', 127.0703, 37.5404], ['왕십리역', 127.0371, 37.5612], ['사당역', 126.9816, 37.4765],
    ['종로3가역', 126.9917, 37.5704], ['판교역', 127.1112, 37.3948], ['수원역', 126.9997, 37.2659],
    ['인천시청역', 126.7052, 37.4563], ['킨텍스', 126.7453, 37.6688], ['노원역', 127.0617, 37.6551],
    ['고속터미널역', 127.0049, 37.5050], ['합정역', 126.9139, 37.5495], ['용산역', 126.9648, 37.5299],
    ['성수역', 127.0557, 37.5446], ['이태원역', 126.9946, 37.5345], ['교대역', 127.0141, 37.4934],
    ['신도림역', 126.8913, 37.5088], ['동대문역사문화공원역', 127.0074, 37.5651], ['양재역', 127.0343, 37.4846],
    ['선릉역', 127.0490, 37.5045], ['삼성역', 127.0632, 37.5088], ['을지로3가역', 126.9918, 37.5662],
    ['영등포역', 126.9073, 37.5156], ['구로디지털단지역', 126.9013, 37.4852], ['수서역', 127.1017, 37.4873],
    ['서현역', 127.1234, 37.3850], ['광화문역', 126.9767, 37.5710], ['청량리역', 127.0470, 37.5802],
    ['시청역', 126.9772, 37.5657], ['혜화역', 127.0019, 37.5822], ['안국역', 126.9856, 37.5765],
    ['압구정역', 127.0286, 37.5270], ['신사역', 127.0201, 37.5163], ['역삼역', 127.0366, 37.5006],
    ['망원역', 126.9104, 37.5560], ['연남동', 126.9226, 37.5622], ['상수역', 126.9228, 37.5477],
    ['공덕역', 126.9514, 37.5443], ['마곡나루역', 126.8290, 37.5667], ['김포공항역', 126.8013, 37.5624],
    ['부평역', 126.7235, 37.4895], ['분당 정자역', 127.1084, 37.3670], ['광교중앙역', 127.0516, 37.2886],
    ['일산 정발산역', 126.7733, 37.6596], ['의정부역', 127.0463, 37.7385], ['하남 미사역', 127.1928, 37.5630],
  ].map(([name, x, y]) => ({ name, x, y, address: '데모 데이터' }));

  // 이동수단별 추정: 직선거리 x 우회계수 / 평균속도 + 고정 오버헤드(대기·환승·주차 등)
  function demoRoute(a, b, departMs, withPath, mode = 'car') {
    const straight = haversine(a, b);
    const h = new Date((departMs || Date.now()) + KST).getUTCHours();
    const rush = (h >= 7 && h < 10) || (h >= 17 && h < 20);
    const P = {
      car: { k: 1.35, kmh: rush ? 20 : 30, over: 180 },
      transit: { k: 1.3, kmh: rush ? 20 : 23, over: straight < 1500 ? 120 : 480 },
      walk: { k: 1.25, kmh: 4.5, over: 0 },
    }[mode] || {};
    const dist = straight * P.k;
    const duration = straight < 30 ? 0 : Math.round(dist / (P.kmh * 1000 / 3600) + P.over);
    return { duration, distance: Math.round(dist), path: [[a.x, a.y], [b.x, b.y]], estimated: true };
  }
  const demoProviders = {
    async search(q) { return DEMO_PLACES.filter((p) => p.name.includes(q)).slice(0, 8); },
    async snap(pt) {
      let best = null, bd = Infinity;
      for (const p of DEMO_PLACES) { const d = haversine(pt, p); if (d < bd) { bd = d; best = p; } }
      return bd < 2500 ? { ...best } : { name: bd < 6000 ? `${best.name} 인근` : '중간 지점', x: pt.x, y: pt.y, address: `${best.name}에서 ${(bd / 1000).toFixed(1)}km` };
    },
    async route(a, b, departMs, withPath, mode) { return demoRoute(a, b, departMs, withPath, mode); },
    async reverse(pt) {
      let best = null, bd = Infinity;
      for (const p of DEMO_PLACES) { const d = haversine(pt, p); if (d < bd) { bd = d; best = p; } }
      return bd < 1500 ? `${best.name} 근처` : '';
    },
    live: { car: false, transit: false, walk: false },
  };

  // ---------------------------------------------------------------- 알고리즘
  function pointAlong(path, frac) {
    const seg = []; let total = 0;
    for (let i = 1; i < path.length; i++) {
      const d = haversine({ x: path[i - 1][0], y: path[i - 1][1] }, { x: path[i][0], y: path[i][1] });
      seg.push(d); total += d;
    }
    let want = total * frac;
    for (let i = 0; i < seg.length; i++) {
      if (want <= seg[i]) {
        const t = seg[i] ? want / seg[i] : 0;
        return { x: path[i][0] + (path[i + 1][0] - path[i][0]) * t, y: path[i][1] + (path[i + 1][1] - path[i][1]) * t };
      }
      want -= seg[i];
    }
    const l = path[path.length - 1];
    return { x: l[0], y: l[1] };
  }

  function createEngine(P) {
    const route = (a, b, t, withPath, mode) => P.route(a, b, t, withPath, mode || 'car');

    // 1. 출발시간: 출발시각이 바뀌면 교통도 바뀌므로 반복 보정 (최대 4회, 1분 이내 수렴)
    async function departureTime(origin, dest, arriveByMs, bufferMin = 0, mode = 'car') {
      const target = arriveByMs - bufferMin * 60000;
      let depart = target - (await route(origin, dest, target - 3600000, false, mode)).duration * 1000;
      let r;
      for (let i = 0; i < 4; i++) {
        r = await route(origin, dest, depart, true, mode);
        const next = target - r.duration * 1000;
        if (Math.abs(next - depart) < 60000) { depart = next; break; }
        depart = next;
      }
      depart = Math.floor(depart / 60000) * 60000;
      return {
        mode, departAt: fmtKST(depart), departMs: depart,
        durationMin: Math.round(r.duration / 60), distanceKm: +(r.distance / 1000).toFixed(1),
        arriveAt: fmtKST(depart + r.duration * 1000), bufferMin, path: r.path, steps: r.steps || null,
        estimated: !!r.estimated, live: P.live[mode] && !r.estimated,
      };
    }

    // 2. 만남지점: 각자 O_i -> M -> (함께) D
    //   together: 이동량 합(각자 이동 + 함께 1회) + 0.5 x 전체 도착시간 + 대기 페널티
    //   fast    : (마지막 사람 도착 + 함께 이동) + 대기 페널티
    async function meetingPoint(origins, dest, arriveByMs, opts = {}) {
      const mode = opts.mode || 'car', waitWeight = opts.waitWeight ?? 0.5;
      const baseTime = arriveByMs ? arriveByMs - 3600000 : Date.now();
      const om = (o) => o.mode || mode; // 사람마다 이동수단 (없으면 공통값)
      const direct = await pool(origins, 4, (o) => route(o, dest, baseTime, true, om(o)));

      const raw = [];
      direct.forEach((r) => { for (const f of [0.2, 0.35, 0.5, 0.65, 0.8]) raw.push(pointAlong(r.path, f)); });
      const c = { x: origins.reduce((s, o) => s + o.x, 0) / origins.length, y: origins.reduce((s, o) => s + o.y, 0) / origins.length };
      raw.push(c, { x: (c.x + dest.x) / 2, y: (c.y + dest.y) / 2 });

      const snapped = await pool(raw, 4, P.snap);
      const cands = [];
      for (const p of snapped) if (!cands.some((q) => haversine(p, q) < 300) && haversine(p, dest) > 300) cands.push(p);
      const limited = cands.slice(0, opts.maxCandidates || 14);
      if (!limited.length) throw new Error('후보 지점을 찾지 못했어요. 출발지와 목적지가 너무 가까울 수 있어요.');

      // 만난 뒤 함께 가는 구간: together = 차 한 대로, fast = 차·대중교통·도보 중 가장 빠른 방법
      const legAfter = async (m, withPath) => {
        if (opts.goal !== 'fast') return { ...(await route(m, dest, baseTime, withPath, 'car')), mode: 'car' };
        const ms = ['car', 'transit'].concat(haversine(m, dest) < 3000 ? ['walk'] : []);
        const rs = await Promise.all(ms.map((x) => route(m, dest, baseTime, withPath, x).then((r) => ({ ...r, mode: x })).catch(() => null)));
        const ok = rs.filter(Boolean).sort((a, b) => a.duration - b.duration);
        if (!ok.length) throw new Error('만남 장소에서 목적지까지 가는 길을 찾지 못했어요');
        return ok[0];
      };
      // 일부 후보만 경로가 없으면 그 후보만 빼고 계속한다. 모두 실패하면 첫 오류를 알린다.
      let firstErr = null;
      const scored = (await pool(limited, 3, async (m) => { try {
        const legs = await pool(origins, 4, (o) => route(o, m, baseTime, false, om(o)));
        const toDest = await legAfter(m, false);
        const t = legs.map((l) => l.duration);
        const meetWait = Math.max(...t);
        const avgWait = t.reduce((s, x) => s + (meetWait - x), 0) / t.length;
        const total = meetWait + toDest.duration;
        const effort = t.reduce((s, x) => s + x, 0) + toDest.duration;
        const base = opts.goal === 'fast' ? total : effort + 0.5 * total;
        return { place: m, legs: t, toDest: toDest.duration, toDestMode: toDest.mode, total, avgWait, score: base + waitWeight * avgWait };
      } catch (e) { firstErr = firstErr || e; return null; } })).filter(Boolean);
      if (!scored.length) throw firstErr;
      scored.sort((a, b) => a.score - b.score);

      const results = await pool(scored.slice(0, 3), 2, async (s) => {
        const legPaths = await pool(origins, 4, async (o) => (await route(o, s.place, baseTime, true, om(o))).path);
        const after = await legAfter(s.place, true), destPath = after.path;
        const meetAt = arriveByMs ? arriveByMs - s.toDest * 1000 : null;
        return {
          place: s.place, legPaths, destPath,
          toDestMode: s.toDestMode, toDestSteps: after.steps || null,
          totalMin: Math.round(s.total / 60), toDestMin: Math.round(s.toDest / 60), avgWaitMin: Math.round(s.avgWait / 60),
          meetAt: meetAt ? fmtKST(meetAt) : null, arriveAt: arriveByMs ? fmtKST(arriveByMs) : null,
          people: origins.map((o, i) => ({
            name: o.label || o.name, mode: om(o),
            toMeetMin: Math.round(s.legs[i] / 60),
            directMin: Math.round(direct[i].duration / 60),
            departAt: meetAt ? fmtKST(Math.floor((meetAt - s.legs[i] * 1000) / 60000) * 60000) : null,
          })),
        };
      });
      return { mode, results, candidatesEvaluated: limited.length, live: P.live[mode] };
    }

    return { departureTime, meetingPoint, search: P.search };
  }


  // ---------------------------------------------------------------- 실제 API 공급자
  // keys: { kakaoRest, odsay, tmap }. 없는 키의 수단은 추정치로 대체.
  // fetchImpl: 브라우저/Node 모두 표준 fetch. 서버와 브라우저(정적 호스팅)에서 같은 코드를 씀.
  const routeCache = new Map();
  function createLiveProviders(keys = {}, fetchImpl = fetch) {
    // ODsay 키에는 + / = 가 들어간다. 이미 인코딩된 채(%2B 등) 붙여넣었으면 원래대로 되돌려 이중 인코딩을 막는다.
    const odsayKey = /%(2B|2F|3D)/i.test(keys.odsay || '') ? decodeURIComponent(keys.odsay) : keys.odsay;
    const kakaoTime = (ms) => fmtKST(ms).replace(/[-: ]/g, '');
    async function getJSON(url, init) {
      const res = await fetchImpl(url, init);
      const text = await res.text();
      if (!res.ok) {
        let msg = text.slice(0, 160);
        try { const j = JSON.parse(text); msg = j.message || j.msg || (j.error && [j.error.code, j.error.message || j.error.msg].filter(Boolean).join(' ')) || msg; } catch (e) {}
        const err = new Error(`${res.status} ${msg}`); err.status = res.status; throw err;
      }
      return JSON.parse(text);
    }
    const kakao = (url) => getJSON(url, { headers: { Authorization: `KakaoAK ${keys.kakaoRest}` } });
    const live = { car: !!keys.kakaoRest, transit: !!keys.odsay, walk: !!keys.tmap };

    async function search(q) {
      if (!keys.kakaoRest) return demoProviders.search(q);
      const j = await kakao(`https://dapi.kakao.com/v2/local/search/keyword.json?size=8&query=${encodeURIComponent(q)}`);
      return j.documents.map((d) => ({ name: d.place_name, x: +d.x, y: +d.y, address: d.road_address_name || d.address_name }));
    }
    async function snap(pt) {
      if (!keys.kakaoRest) return demoProviders.snap(pt);
      try {
        const j = await kakao(`https://dapi.kakao.com/v2/local/search/category.json?category_group_code=SW8&x=${pt.x}&y=${pt.y}&radius=2000&sort=distance&size=1`);
        const d = j.documents[0];
        if (d) return { name: d.place_name, x: +d.x, y: +d.y, address: d.road_address_name || d.address_name };
      } catch (e) { /* 좌표 그대로 */ }
      return { name: '중간 지점', x: pt.x, y: pt.y, address: await reverse(pt).catch(() => '') };
    }
    async function car(a, b, departMs, withPath) {
      const future = departMs && departMs > Date.now() + 5 * 60000;
      const qs = `origin=${a.x},${a.y}&destination=${b.x},${b.y}&priority=RECOMMEND&summary=${withPath ? 'false' : 'true'}`;
      const j = await kakao(future
        ? `https://apis-navi.kakaomobility.com/v1/future/directions?${qs}&departure_time=${kakaoTime(departMs)}`
        : `https://apis-navi.kakaomobility.com/v1/directions?${qs}`);
      const r = j.routes && j.routes[0];
      if (!r || r.result_code !== 0) throw new Error(`자동차 경로를 찾지 못했어요 (${r ? r.result_msg : '응답 없음'})`);
      const p = [];
      if (withPath) for (const s of r.sections || []) for (const rd of s.roads || [])
        for (let i = 0; i < rd.vertexes.length; i += 2) p.push([rd.vertexes[i], rd.vertexes[i + 1]]);
      return { duration: r.summary.duration, distance: r.summary.distance, path: p.length > 1 ? p : [[a.x, a.y], [b.x, b.y]] };
    }
    async function walk(a, b) {
      if (!keys.tmap) return demoRoute(a, b, null, false, 'walk');
      const j = await getJSON('https://apis.openapi.sk.com/tmap/routes/pedestrian?version=1', {
        method: 'POST', headers: { appKey: keys.tmap, 'Content-Type': 'application/json' },
        body: JSON.stringify({ startX: a.x, startY: a.y, endX: b.x, endY: b.y, startName: encodeURIComponent('출발'), endName: encodeURIComponent('도착') }),
      });
      const f = j.features || [];
      if (!f.length) throw new Error('도보 경로를 찾지 못했어요');
      const p = [];
      for (const ft of f) if (ft.geometry.type === 'LineString') for (const c of ft.geometry.coordinates) p.push(c);
      return { duration: f[0].properties.totalTime, distance: f[0].properties.totalDistance, path: p.length > 1 ? p : [[a.x, a.y], [b.x, b.y]] };
    }
    // TMAP이 막혀도(키 오류·한도 초과) 앱이 멈추지 않게 도보는 추정치로 대신한다
    const walkSafe = (a, b) => walk(a, b).catch(() => demoRoute(a, b, null, false, 'walk'));
    // ODsay: 출발시각 지정 없음 (현재 시간표 기준)
    async function transit(a, b) {
      const j = await getJSON(`https://api.odsay.com/v1/api/searchPubTransPathT?SX=${a.x}&SY=${a.y}&EX=${b.x}&EY=${b.y}&apiKey=${encodeURIComponent(odsayKey)}`);
      if (j.error) {
        const e = Array.isArray(j.error) ? j.error[0] : j.error, code = String(e.code || '');
        if (code === '-98' || haversine(a, b) < 800) return { ...(await walkSafe(a, b)), steps: [{ type: 'walk', label: '도보' }] };
        throw new Error(`대중교통 경로를 찾지 못했어요 (${e.message || e.msg || code})`);
      }
      const best = j.result.path[0];
      const p = [[a.x, a.y]], steps = [];
      for (const sp of best.subPath) {
        if (sp.trafficType === 3) { if (sp.sectionTime) steps.push({ type: 'walk', label: '도보', min: sp.sectionTime }); continue; }
        const lane = (sp.lane && sp.lane[0]) || {};
        steps.push({ type: sp.trafficType === 1 ? 'subway' : 'bus', label: `${lane.name || lane.busNo || ''}`.trim(), from: sp.startName, to: sp.endName, min: sp.sectionTime });
        for (const st of (sp.passStopList && sp.passStopList.stations) || []) p.push([+st.x, +st.y]);
      }
      p.push([b.x, b.y]);
      return { duration: best.info.totalTime * 60, distance: best.info.totalDistance, path: p, steps };
    }
    async function route(a, b, departMs, withPath, mode) {
      if (!live[mode]) return demoRoute(a, b, departMs, withPath, mode);
      if (haversine(a, b) < 50) return { duration: 0, distance: 0, path: [[a.x, a.y], [b.x, b.y]] };
      const t = mode === 'car' && departMs > Date.now() + 5 * 60000 ? kakaoTime(departMs) : 'now';
      const key = [mode, a.x, a.y, b.x, b.y, t, mode === 'car' ? withPath : ''].join(',');
      if (!routeCache.has(key)) {
        const pr = mode === 'car' ? car(a, b, departMs, withPath) : mode === 'transit' ? transit(a, b) : walkSafe(a, b);
        routeCache.set(key, pr);
        pr.catch(() => routeCache.delete(key));
        if (routeCache.size > 3000) routeCache.delete(routeCache.keys().next().value);
      }
      return routeCache.get(key);
    }
    // 키 확인용: 각 API를 한 번씩 가볍게 호출
    async function test(which) {
      const A = { x: 126.9707, y: 37.5547 }, B = { x: 126.9772, y: 37.5657 }; // 서울역 -> 시청역
      if (which === 'kakaoRest') { const r = await search('서울역'); await car(A, B, null, false); return `장소 검색과 자동차 길찾기 OK (${r[0] ? r[0].name : '결과 없음'})`; }
      if (which === 'odsay') { const r = await transit(A, { x: 127.0276, y: 37.4979 }); return `대중교통 OK (서울역→강남역 ${Math.round(r.duration / 60)}분)`; }
      if (which === 'tmap') { const r = await walk(A, B); return `도보 OK (서울역→시청역 ${Math.round(r.duration / 60)}분)`; }
    }
    // 좌표 -> 주소 (현 위치 표시용)
    async function reverse(pt) {
      if (!keys.kakaoRest) return demoProviders.reverse(pt);
      const j = await kakao(`https://dapi.kakao.com/v2/local/geo/coord2address.json?x=${pt.x}&y=${pt.y}`);
      const d = j.documents && j.documents[0];
      return d ? ((d.road_address && d.road_address.address_name) || d.address.address_name) : '';
    }
    return { search, snap, route, live, test, reverse };
  }

  return { createEngine, createLiveProviders, demoProviders, demoRoute, haversine, pool, parseKST, fmtKST, KST, MODES, DEMO_PLACES };
});
