import test from 'node:test';
import assert from 'node:assert/strict';
import { parse } from 'node-html-parser';
import { decode, encodeForm } from '../lib/client.js';
import { extract } from '../lib/extract.js';
import { search } from '../lib/search.js';

const rows = [
  { date: '2026-01-02', place: '시민회관', content: '신년 회의', note: '', person: '홍길동' },
  { date: '2026-01-03', place: '구청', content: '예산 회의', note: '', person: '김철수' },
  { date: '2026-01-04', place: '공원', content: '산책', note: '우산', person: '이영희' },
];

test('OR는 하나라도, AND는 모두 들어 있어야 한다', () => {
  assert.equal(search(rows, ['회의', '공원', ''], 'or').length, 3);
  assert.deepEqual(search(rows, ['회의', '구청'], 'and').map((r) => r.date), ['2026-01-03']);
  assert.equal(search(rows, ['시민 회관']).length, 1);
  assert.equal(search(rows, ['', ' ']).length, 0);
});

test('키워드는 항목 경계를 넘어 붙지 않는다', () => {
  assert.equal(search(rows, ['회관신년']).length, 0);
});

test('EUC-KR 폼과 본문', () => {
  assert.equal(encodeForm([['id', '가 a']], 'euc-kr'), 'id=%B0%A1+a');
  assert.equal(encodeForm([['id', '가&']]), 'id=%EA%B0%80%26');
  assert.equal(decode(Buffer.from([0xb0, 0xa1]), 'text/html; charset=euc-kr').text, '가');
});

test('목록 표: 빈 날짜는 앞 날짜를 잇는다', () => {
  const r = extract(parse(`<table><tr><th>일시</th><th>시간</th><th>장소</th><th>내용</th><th>비고</th><th>담당자</th></tr>
    <tr><td>1/2</td><td>10:00</td><td>시민회관</td><td>회의<br>2부</td><td>&nbsp;</td><td>홍길동</td></tr>
    <tr><td></td><td></td><td>구청</td><td>면담</td><td>A&amp;B</td><td></td></tr></table>`));
  assert.deepEqual(r, [
    { date: '1/2 10:00', place: '시민회관', content: '회의\n2부', note: '', person: '홍길동' },
    { date: '1/2 10:00', place: '구청', content: '면담', note: 'A&B', person: '' },
  ]);
});

test('상세 표', () => {
  const r = extract(parse('<table><tr><th>일 시</th><td>1/2</td></tr><tr><th>장소</th><td>구청</td></tr><tr><th>담당자</th><td>홍길동</td></tr></table>'));
  assert.deepEqual(r, [{ date: '1/2', place: '구청', content: '', note: '', person: '홍길동' }]);
});
