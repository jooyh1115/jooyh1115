import { label, meetingsOf, summarize } from './people.js';
import { xlsx } from './xlsx.js';

const timeOf = (e) => e.date.slice(e.day.length).trim();

export function pressBook(events) {
  const { people, unnamed } = summarize(events);
  const order = new Map(people.map((p, i) => [label(p), i]));
  const meetings = meetingsOf(events).sort((a, b) => order.get(label(a.person)) - order.get(label(b.person)) || b.event.date.localeCompare(a.event.date));
  const rest = (e) => [e.content, e.status, e.note];
  const REST = [['일정', 30], ['상태', 8], ['상세 내용', 60]];
  return xlsx([
    { name: '기자 목록', columns: [['이름', 12], ['언론사', 16], ['만난 횟수', 11], ['최근 만난 날짜', 16]], rows: people.map((p) => [p.name, p.outlet ?? '미상', p.count, p.last]) },
    {
      name: '만남 내역',
      columns: [['이름', 12], ['언론사', 16], ['만난 날짜', 13], ['시간', 13], ['장소', 24], ['같이 만난 사람', 40], ['배석자', 22], ...REST],
      rows: meetings.map(({ person: p, event: e, companions }) => [p.name, p.outlet ?? '미상', e.day, timeOf(e), e.place, companions.map(label).join(', '), e.attendees.join(', '), ...rest(e)]),
    },
    ...(unnamed.length ? [{ name: '이름 확인 필요', columns: [['날짜', 13], ['시간', 13], ['장소', 24], ...REST], rows: unnamed.map((e) => [e.day, timeOf(e), e.place, ...rest(e)]) }] : []),
  ]);
}

export const keywordBook = (records) => xlsx([{
  name: '일정',
  columns: [['날짜', 13], ['시간', 13], ['장소', 24], ['내용', 34], ['상태', 8], ['비고', 60], ['담당자', 16]],
  rows: records.map((e) => [e.day, timeOf(e), e.place, e.content, e.status, e.note, e.person]),
}]);
