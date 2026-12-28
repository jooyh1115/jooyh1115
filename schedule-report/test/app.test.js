import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { Client, decode, encodeForm, login } from '../lib/client.js';
import { personReport, summarize } from '../lib/people.js';
import { pressEvents, withReporters } from '../lib/reporters.js';
import { find, hasAll, openSearch, structure } from '../lib/site.js';
import { fake, visited } from './fake-site.js';

fake.listen(0, '127.0.0.1');
await once(fake, 'listening');
test.after(() => { fake.close(); fake.closeAllConnections(); });

async function send({ url, ...init }) {
  const res = await fetch(url, { ...init, redirect: 'manual' });
  return { status: res.status, headers: [...res.headers], bytes: new Uint8Array(await res.arrayBuffer()) };
}
async function open(password = 'p&w') {
  const client = new Client(`http://127.0.0.1:${fake.address().port}/m/`, send);
  return [client, await openSearch(client, await login(client, '홍길동', password))];
}

test('일정검색 결과를 항목별로 읽는다', async () => {
  const found = await find(...await open(), ['꾸미', '생방'], { from: '2025-06-01', to: '2025-06-30' });
  assert.deepEqual(found.map((r) => [r.date, r.place, r.content, r.status, r.person]), [
    ['2025-06-20 08:10~08:40', '방송센터(본관) 3층', '불교방송 아침뉴스(생방)', '확정', '다 (등록)'],
    ['2025-06-12 12:00', '나무식당', '꾸미오찬', '확정', '다 (등록)'],
    ['2025-06-11 15:40', '회의실', '연뉴tv 여름 인터뷰', '확정', '오하나 선임'],
  ]);
  assert.match(found[0].note, /출연 일정은\n<아침 뉴스\(08:00~09:00\)>\n- 앵커/);
  assert.ok(!found[2].note.includes('담당과'));
});

test('AND 조건', async () => {
  const found = await find(...await open(), ['꾸미']);
  assert.deepEqual(found.filter((r) => hasAll(r, ['꾸미', '바다식당'])).map((r) => r.day), ['2025-05-05']);
});

test('기자별 횟수, 언론사, 동석한 기자', async () => {
  const [client, page] = await open();
  const events = pressEvents(await find(client, page, ['기자', '꾸미']));
  const { people, unnamed } = summarize(events);
  assert.deepEqual(Object.fromEntries(people.map((p) => [p.name, `${p.outlets} ${p.count} ${p.last}`])), {
    김철수: '한국일보 2 2025-06-12', 박가을: '서울경제 2 2025-06-12', 홍길동: 'BBS 1 2025-06-20', 이영희: '뉴스1 1 2025-06-12',
    최하늘: 'KBS 1 2025-06-12', 심바다: '경향신문 1 2025-06-12', 장별이: '연합뉴스TV 1 2025-06-11',
  });
  assert.equal(unnamed.length, 0); // 기자회견과 취소된 일정은 빠진다
  const more = withReporters(await find(client, page, ['김철수']));
  const r = personReport([...events, ...more.filter((e) => e.content.includes('결혼식'))], '김철수');
  assert.equal(r.events.length, 3);
  assert.deepEqual(r.companions[0], { name: '박가을', outlets: ['서울경제'], count: 2, last: '2025-06-12' });
  assert.equal(r.companions.length, 4);
});

test('틀린 비밀번호는 사이트의 안내를 보여 준다', async () => {
  await assert.rejects(open('x'), /비밀번호가 틀립니다/);
});

test('구조 파일에는 내용이 남지 않는다', async () => {
  const [client, page] = await open();
  await find(client, page, ['꾸미']);
  const text = structure(client);
  assert.match(text, /일정검색/);
  assert.doesNotMatch(text, /김철수|한국일보|2025|나무식당/);
});

test('등록·삭제·로그아웃 화면은 열지 않는다', () => {
  assert.ok(visited.includes('/plan/search.php'));
  assert.ok(!visited.some((p) => /write|logout|memo/.test(p)));
});

test('한글 폼은 사이트의 문자 집합으로 보낸다', () => {
  assert.equal(encodeForm([['id', '가 a']], 'euc-kr'), 'id=%B0%A1+a');
  assert.equal(encodeForm([['id', '가&']]), 'id=%EA%B0%80%26');
});

test('문자 집합을 안 적은 EUC-KR 화면도 알아본다', () => {
  const r = decode(Uint8Array.of(0xb0, 0xa1), 'text/html');
  assert.deepEqual(r, { text: '가', charset: 'euc-kr' });
  assert.equal(decode(new TextEncoder().encode('가'), 'text/html').charset, 'utf-8');
});

test('구조 파일에 비밀번호가 들어가지 않는다', async () => {
  const client = new Client(`http://127.0.0.1:${fake.address().port}/m/`, send);
  await assert.rejects(login(client, '홍길동', 'secretpw'));
  assert.doesNotMatch(structure(client), /secretpw/);
});

test('쿠키가 다른 사이트로 나가지 않는다', async () => {
  const client = new Client('http://a.test/', async () => ({ status: 302, headers: [['Location', 'http://b.test/']], bytes: new Uint8Array() }));
  await assert.rejects(client.request('/'), /다른 사이트/);
});
