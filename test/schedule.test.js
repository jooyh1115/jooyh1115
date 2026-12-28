import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTimeline, daysFor, kstStart, markBora, mbcBora, nowNext, parsers } from '../public/schedule.js';
import { parseMbcBora } from '../lib/resolve.js';

const at = (ymd, h, m = 0) => kstStart(ymd) + (h * 60 + m) * 60_000;

test('편성표: 1부·2부는 합치고 짧은 안내 방송은 앞 프로그램에 붙인다', () => {
  const list = buildTimeline([{ ymd: '20261227', list: [
    { title: '음악 1부', start: '10:00' }, { title: '날씨', start: '10:58' }, { title: '음악 2부', start: '11:00' }, { title: '뉴스', start: '12:00', end: '12:30' },
  ] }]);
  assert.deepEqual(list.map((p) => [p.title, p.start, p.end]), [
    ['음악', at('20261227', 10), at('20261227', 12)], ['뉴스', at('20261227', 12), at('20261227', 12, 30)]]);
  assert.equal(nowNext(list, at('20261227', 11, 59)).next.title, '뉴스');
  assert.equal(nowNext(list, at('20261227', 13)), null);
});

test('편성표: 자정을 넘기는 프로그램과 다음 날 첫 프로그램이 이어진다', () => {
  const list = buildTimeline([
    { ymd: '20261227', list: [{ title: 'A', start: '22:00', end: '00:00' }, { title: 'B', start: '24:00', end: '26:00' }] },
    { ymd: '20261228', list: [{ title: 'C', start: '02:00', end: '04:00' }] }]);
  const { now, next } = nowNext(list, at('20261228', 1));
  assert.equal(now.title, 'B');
  assert.equal(next.title, 'C');
  assert.equal(nowNext(list, at('20261227', 23)).next.title, 'B');
  assert.deepEqual(daysFor(at('20261228', 1)), ['20261227', '20261228', '20261229']);
  assert.deepEqual(daysFor(at('20261227', 20)), ['20261227', '20261228']);
});

test('편성표: 방송사 HTML에서 제목만 꺼내고 요일을 가린다', () => {
  const cbs = '<div class="swiper-slide" data-fulldate="20261227">일<div class="swiper-slide active" data-fulldate="20261227"><div class="time">05:00</div><div class="program"><a>A &lt;B&gt;</a> <div class="mc">목사</div></div>';
  assert.deepEqual(parsers.cbs(cbs, undefined, '20261227'), [{ start: '05:00', title: 'A <B>' }]);
  const tbn = '<p class="tts">경인</p><div class="weekday"><strong>06:00</strong><span>평일</span></div><div class="weekend"><strong>07:00</strong><span>주말</span></div>';
  assert.equal(parsers.tbn(tbn, '경인', '20261227')[0].title, '주말');
  assert.equal(parsers.tbn(tbn, '경인', '20261228')[0].title, '평일');
});

test('편성표: 보이는 라디오 편성인지 알 수 있다', () => {
  const list = buildTimeline([{ ymd: '20261228', list: parsers.sbs(JSON.stringify([
    { title: 'A', start_time: '10:00', end_time: '11:00', is_bora: 'Y' }, { title: 'B', start_time: '11:00', end_time: '12:00', is_bora: 'N' }])) }]);
  assert.deepEqual(list.map((p) => p.bora), [true, false]);
});

test('편성표: MBC 보이는 라디오 시간을 프로그램에 표시한다', () => {
  const text = JSON.stringify([{ Channel: 'STFM', BroadCastID: '1', StartTime: '1420', EndTime: '1557', BroadDate: '2026-12-28' }]);
  const line = buildTimeline([{ ymd: '20261228', list: [{ title: 'A', start: '13:00', end: '14:05' }, { title: 'B', start: '14:05', end: '16:00' }] }]);
  const marked = markBora(line, mbcBora(text, 'STFM'));
  assert.deepEqual(marked.map((p) => p.bora), [false, true]);
  assert.equal(marked[1].boraFrom, Date.parse('2026-12-28T14:20:00+09:00'));
  const at = (t) => parseMbcBora(text, 'STFM', Date.parse(`2026-12-28T${t}:00+09:00`))?.BroadCastID;
  assert.deepEqual([at('14:19'), at('14:20'), at('15:57')], [undefined, '1', undefined]);
});
