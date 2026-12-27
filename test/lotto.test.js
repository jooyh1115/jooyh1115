import test from 'node:test';
import assert from 'node:assert/strict';
import '../lotto/data.js';
import '../lotto/logic.js';
const L = globalThis.Lotto, D = globalThis.LOTTO_DATA;
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);

test('로또 데이터는 회차마다 서로 다른 번호 7개다', () => {
  assert.ok(D.length >= 1255);
  for (const r of D) { assert.equal(r.length, 13); assert.equal(new Set(r.slice(0, 7)).size, 7); }
});
test('등수 판정', () => {
  const r = [1, 2, 3, 4, 5, 6, 7];
  assert.deepEqual([[1,2,3,4,5,6],[1,2,3,4,5,7],[1,2,3,4,5,8],[1,2,3,4,7,8],[1,2,3,7,8,9],[1,2,7,8,9,10]].map(g => L.rank(g, r)), [1,2,3,4,5,0]);
});
test('이론 확률의 합은 1이고 조합 수가 맞다', () => {
  assert.equal(L.TOTAL, 8145060);
  for (const t of [L.oddTheory, L.pairTheory, L.sumTheory]) near(L.sum(t), 1);
  near(L.sumTheory.reduce((s, p, i) => s + p * i, 0), 138);
});
test('출현 횟수와 미출현 회차', () => {
  const rows = [[1,2,3,4,5,6,7],[1,8,9,10,11,12,13]];
  assert.equal(L.counts(rows)[1], 2);
  assert.equal(L.counts(rows)[7], 0); assert.equal(L.counts(rows, true)[7], 1);
  assert.equal(L.gaps(rows)[1], 0); assert.equal(L.gaps(rows)[2], 1); assert.equal(L.gaps(rows)[45], 2);
});
test('당첨번호로 되짚으면 그 회차에 1등이 나온다', () => {
  const b = L.backtest(L.nums(D[1254]), D);
  assert.ok(b.hits.some(h => h.no === 1255 && h.rank === 1 && h.prize === 2038660849));
  assert.equal(b.spent, 87 * 2000 + (D.length - 87) * 1000);
});
test('번호 뽑기는 고정·제외·조건을 지킨다', () => {
  const weights = L.counts(D);
  for (let i = 0; i < 300; i++) {
    const g = L.generate({ fixed: [7, 8], excluded: [1, 2, 3], weights, balanced: true, midSum: true, noRun: true });
    assert.equal(new Set(g).size, 6);
    assert.ok(g.includes(7) && g.includes(8) && !g.some(x => x < 4));
    assert.ok(L.odd(g) > 1 && L.odd(g) < 5 && L.sum(g) >= 100 && L.sum(g) <= 175);
    assert.ok(!g.some((x, k) => k > 1 && x === g[k - 2] + 2));
  }
  assert.equal(L.generate({ fixed: [1, 2, 3], noRun: true }), null);
  assert.equal(L.generate({ excluded: L.range(1, 40) }), null);
});
test('번호 입력 검사', () => {
  assert.deepEqual(L.parse('1, 2 3/4 5 45').nums, [1,2,3,4,5,45]);
  for (const s of ['1 2 3', '1 2 3 4 5 46', '1 1 2 3 4 5', '']) assert.ok(L.parse(s).error);
});
test('매주 추천은 회차마다 고정되고 조건을 지킨다', () => {
  for (let no = 1100; no <= D.length + 1; no++) {
    const w = L.weekly(no, D), past = new Set(D.slice(0, no - 1).map(r => L.nums(r).join()));
    assert.equal(new Set([...w.all, ...w.recent].map(String)).size, 10);
    for (const [m, span] of [['all', 0], ['recent', 100]]) {
      const ok = L.commonZones(no, D, span);
      assert.equal(new Set(w[m].flat()).size, 30);
      for (const g of w[m]) assert.ok(ok.has(L.zone(g)) && !past.has(g.join()) && !g.some((x, k) => k > 1 && x === g[k - 2] + 2));
    }
  }
  assert.deepEqual(L.weekly(1200, D), L.weekly(1200, D.slice(0, 1199)));   // 이후 회차를 보지 않는다
  const b = L.ledger(D.length - 9, D.length, D);
  for (const m of ['all', 'recent']) { assert.equal(b[m].spent, 50000); assert.equal(L.sum(b[m].wins), 50); }
});
