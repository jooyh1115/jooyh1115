import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createApp } from '../server.js';

const visited = [];
// 로그인, 달력, 상세 화면이 있는 모의 사이트
const fake = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  visited.push(url.pathname);
  let body = '';
  for await (const c of req) body += c;
  const authed = req.headers.cookie?.includes('sid=ok');
  const page = (html) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(html); };
  if (url.pathname === '/m/login_ok.php') {
    if (body === 'token=t1&uid=%ED%99%8D%EA%B8%B8%EB%8F%99&upw=p%26w') res.setHeader('set-cookie', 'sid=ok; path=/');
    else return page('<script>alert("비밀번호가 틀립니다"); history.back();</script>');
    return page('<script>location.href="/m/";</script>');
  }
  if (!authed) return page('<form method="post" action="login_ok.php"><input type="hidden" name="token" value="t1"><input name="uid"><input type="password" name="upw"></form>');
  if (url.pathname === '/m/schedule.php') {
    const m = Number(url.searchParams.get('month') ?? 5);
    return page(`<a href="?year=2026&amp;month=${m - 1}">이전</a><a href="schedule_view.php?no=${m}">회의${m}</a><a href="schedule_delete.php?no=${m}">삭제</a>`);
  }
  if (url.pathname === '/m/schedule_view.php') {
    const n = url.searchParams.get('no');
    return page(`<table><tr><th>일시</th><td>2026-${n}-10 14:00</td></tr><tr><th>장소</th><td>${n % 2 ? '구청' : '시민회관'}</td></tr><tr><th>내용</th><td>회의${n}</td></tr><tr><th>비고</th><td></td></tr><tr><th>담당자</th><td>홍길동</td></tr></table>`);
  }
  page('<a href="schedule.php">일정</a><a href="logout.php">로그아웃</a>');
});

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
}
const site = await listen(fake);
const app = createApp({ site: `${site}/m/` });
const origin = await listen(app);
test.after(() => { for (const s of [fake, app]) { s.close(); s.closeAllConnections(); } });
const post = async (path, data) => {
  const res = await fetch(origin + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
  return [res.status, await res.json()];
};
const who = { id: '홍길동', password: 'p&w' };
const range = { from: '2026-03-01', to: '2026-06-30' };

test('로그인해 기간 안의 달을 모두 훑고 조건에 맞는 일정만 준다', async () => {
  const [status, r] = await post('/api/search', { ...who, ...range, keywords: ['회의3', '시민회관'], mode: 'or' });
  assert.equal(status, 200);
  assert.deepEqual([r.total, r.monthly, r.records.map((x) => x.day)], [4, true, ['2026-03-10', '2026-04-10', '2026-06-10']]);
  assert.equal(r.records[0].person, '홍길동');
  const [, and] = await post('/api/search', { ...who, ...range, keywords: ['회의', '구청'], mode: 'and' });
  assert.equal(and.records.length, 2);
});

test('틀린 비밀번호는 사이트의 안내를 보여 준다', async () => {
  assert.deepEqual(await post('/api/search', { id: '홍길동', password: 'x', ...range, keywords: ['a'] }), [401, { error: '비밀번호가 틀립니다' }]);
});

test('구조 파일에는 내용이 남지 않는다', async () => {
  const [, { text }] = await post('/api/structure', who);
  assert.match(text, /담당자/);
  assert.doesNotMatch(text, /홍길동|구청|2026/);
});

test('삭제·로그아웃 링크는 열지 않는다', () => {
  assert.ok(visited.length > 5);
  assert.ok(!visited.some((p) => /delete|logout/.test(p)));
});

test('입력 확인', async () => {
  assert.equal((await post('/api/search', { ...who, ...range, keywords: [' '] }))[0], 400);
  assert.equal((await post('/api/search', { ...who, from: '2026-05-01', to: '2026-01-01', keywords: ['a'] }))[0], 400);
});
