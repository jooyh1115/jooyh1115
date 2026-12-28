import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { Client, login } from '../lib/client.js';
import { personReport, summarize } from '../lib/people.js';
import { pressEvents } from '../lib/reporters.js';
import { collect, structure } from '../lib/site.js';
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
  return [client, await login(client, '홍길동', password)];
}
const range = { from: '2026-03-01', to: '2026-06-30' };

test('로그인해 기간 안의 달을 모두 훑는다', async () => {
  const seen = [];
  const r = await collect(...await open(), { ...range, progress: (n, total) => seen.push(`${n}/${total}`) });
  assert.deepEqual([r.recognized, r.monthly, r.records.map((x) => x.day)], [true, true, ['2026-03-10', '2026-04-10', '2026-05-10', '2026-06-10']]);
  assert.equal(r.records[0].person, '담당 A');
  assert.equal(seen.length, Number(seen.at(-1).split('/')[1]));
});

test('기자별 횟수와 동석한 기자의 언론사', async () => {
  const events = pressEvents((await collect(...await open(), range)).records);
  const { people, unnamed } = summarize(events);
  assert.deepEqual(people.map((p) => [p.name, p.outlets, p.count, p.last]), [
    ['홍길동', ['조선일보', '한겨레'], 3, '2026-05-10'], ['이영희', ['한겨레'], 1, '2026-05-10'], ['김철수', ['중앙일보'], 1, '2026-03-10'],
  ]);
  assert.equal(unnamed.length, 1);
  const r = personReport(events, '홍길동');
  assert.equal(r.events.length, 3);
  assert.deepEqual(r.companions.map((c) => [c.name, c.outlets]), [['이영희', ['한겨레']], ['김철수', ['중앙일보']]]);
});

test('틀린 비밀번호는 사이트의 안내를 보여 준다', async () => {
  await assert.rejects(open('x'), /비밀번호가 틀립니다/);
});

test('구조 파일에는 내용이 남지 않는다', async () => {
  const text = await structure(...await open());
  assert.match(text, /담당자/);
  assert.doesNotMatch(text, /홍길동|구청|2026/);
});

test('삭제·로그아웃 링크는 열지 않는다', () => {
  assert.ok(visited.length > 5);
  assert.ok(!visited.some((p) => /delete|logout/.test(p)));
});

test('쿠키가 다른 사이트로 나가지 않는다', async () => {
  const client = new Client('http://a.test/', async () => ({ status: 302, headers: [['Location', 'http://b.test/']], bytes: new Uint8Array() }));
  await assert.rejects(client.request('/'), /다른 사이트/);
});
