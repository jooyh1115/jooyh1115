// 화면과 테스트가 함께 쓰는 계산 함수
globalThis.Lotto = (() => {
  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  const ALL = range(1, 45);
  const choose = (n, k) => { if (k < 0 || k > n) return 0; let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return Math.round(r); };
  const TOTAL = choose(45, 6);
  const nums = row => row.slice(0, 6);
  const sum = a => a.reduce((x, y) => x + y, 0);
  const odd = a => a.filter(x => x % 2).length;
  const pairs = a => a.filter((x, i) => i && x === a[i - 1] + 1).length;      // 이웃한 번호 쌍의 수
  const hasRun3 = a => a.some((x, i) => i > 1 && x === a[i - 2] + 2);
  const date = no => new Date(2002, 11, 7 + (no - 1) * 7);

  // rows는 오래된 회차부터. 반환 배열의 0번 칸은 쓰지 않습니다.
  function counts(rows, bonus) {
    const c = Array(46).fill(0);
    for (const r of rows) for (let i = 0; i < (bonus ? 7 : 6); i++) c[r[i]]++;
    return c;
  }
  function gaps(rows, bonus) {
    const g = Array(46).fill(rows.length);
    rows.forEach((r, i) => { for (let k = 0; k < (bonus ? 7 : 6); k++) g[r[k]] = rows.length - 1 - i; });
    return g;
  }
  // 한 회차에 같은 번호가 두 번 나올 수 없으므로 분산을 보정한 카이제곱 검정(자유도 44)
  function fairness(rows, bonus) {
    const k = bonus ? 7 : 6, p = k / 45, n = rows.length, e = n * p, c = counts(rows, bonus);
    const chi = ALL.reduce((s, x) => s + (c[x] - e) ** 2 / e, 0) * 44 / (45 - k);
    const v = 2 / (9 * 44), z = (Math.cbrt(chi / 44) - (1 - v)) / Math.sqrt(v);
    return { expected: e, sd: Math.sqrt(n * p * (1 - p)), chi, p: 1 - normal(z) };
  }
  function normal(z) {
    const t = 1 / (1 + 0.2316419 * Math.abs(z));
    const q = Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return z > 0 ? 1 - q : q;
  }

  const oddTheory = range(0, 6).map(k => choose(23, k) * choose(22, 6 - k) / TOTAL);
  const pairTheory = range(0, 5).map(k => choose(5, k) * choose(40, 6 - k) / TOTAL);
  const sumTheory = (() => {              // sumTheory[s] = 합이 s일 확률
    const w = Array.from({ length: 7 }, () => Array(256).fill(0)); w[0][0] = 1;
    for (const x of ALL) for (let k = 6; k; k--) for (let s = 255; s >= x; s--) w[k][s] += w[k - 1][s - x];
    return w[6].map(v => v / TOTAL);
  })();

  function rank(game, row) {              // 0은 낙첨
    const hit = game.filter(x => row.indexOf(x) > -1 && row.indexOf(x) < 6).length;
    return hit === 6 ? 1 : hit === 5 ? (game.includes(row[6]) ? 2 : 3) : hit === 4 ? 4 : hit === 3 ? 5 : 0;
  }
  function backtest(game, rows) {
    const wins = [0, 0, 0, 0, 0, 0], hits = []; let won = 0, spent = 0;
    rows.forEach((r, i) => {
      spent += i < 87 ? 2000 : 1000;      // 88회부터 한 게임 1,000원
      const k = rank(game, r); wins[k]++;
      if (k) { won += r[7 + k] || 0; hits.push({ no: i + 1, rank: k, prize: r[7 + k] || 0 }); }
    });
    return { wins, won, spent, hits };
  }
  function topPairs(rows, n) {
    const m = new Map();
    for (const r of rows) for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) { const k = r[i] * 100 + r[j]; m.set(k, (m.get(k) || 0) + 1); }
    return [...m].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, n).map(([k, c]) => ({ a: Math.floor(k / 100), b: k % 100, c }));
  }

  const secure = () => { const u = new Uint32Array(1); crypto.getRandomValues(u); return u[0] / 2 ** 32; };
  // o: { fixed, excluded, weights(46칸), balanced, midSum, noRun }. 조건에 맞는 조합을 못 찾으면 null
  function generate(o = {}, rnd = secure) {
    const fixed = o.fixed || [], ex = new Set([...(o.excluded || []), ...fixed]);
    const pool = ALL.filter(x => !ex.has(x));
    if (fixed.length > 6 || fixed.length + pool.length < 6) return null;
    for (let t = 0; t < 4000; t++) {
      const g = [...fixed], rest = [...pool];
      while (g.length < 6) {
        const w = rest.map(x => o.weights ? o.weights[x] : 1);
        let r = rnd() * sum(w), i = 0;
        while (i < rest.length - 1 && (r -= w[i]) >= 0) i++;
        g.push(rest.splice(i, 1)[0]);
      }
      g.sort((a, b) => a - b);
      const s = sum(g), d = odd(g);
      if (o.balanced && (d < 2 || d > 4) || o.midSum && (s < 100 || s > 175) || o.noRun && hasRun3(g)) continue;
      return g;
    }
    return null;
  }
  function parse(text, n = 6) {           // 번호 n개를 읽습니다. 잘못되면 오류 문구
    const a = (String(text).match(/\d+/g) || []).map(Number);
    if (a.length !== n) return { error: `번호 ${n}개를 입력하세요. 지금은 ${a.length}개입니다.` };
    if (a.some(x => x < 1 || x > 45)) return { error: '1부터 45까지만 쓸 수 있습니다.' };
    if (new Set(a).size !== n) return { error: '같은 번호가 두 번 들어 있습니다.' };
    return { nums: a };
  }
  return { ALL, TOTAL, range, choose, nums, sum, odd, pairs, date, counts, gaps, fairness, oddTheory, pairTheory, sumTheory, rank, backtest, topPairs, generate, parse };
})();
