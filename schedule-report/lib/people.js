// 같은 이름이라도 언론사가 다르면 다른 사람으로 본다.
export const idOf = (p) => `${p.name}|${p.outlet ?? ''}`;
export const label = (p) => (p.outlet ? `${p.name}(${p.outlet})` : p.name);

const byDate = (a, b) => b.date.localeCompare(a.date);
export const eventKey = (e) => JSON.stringify([e.date, e.content, e.place, e.note]);
export const merge = (...lists) => [...new Map(lists.flat().map((e) => [eventKey(e), e])).values()].sort(byDate);

// 언론사를 안 적은 날은, 그 이름의 언론사가 하나뿐일 때만 그 사람으로 본다.
function resolver(events) {
  const outlets = new Map();
  for (const { name, outlet } of events.flatMap((e) => e.reporters)) {
    if (outlet) outlets.set(name, (outlets.get(name) ?? new Set()).add(outlet));
  }
  return (r) => {
    const known = outlets.get(r.name);
    return { name: r.name, outlet: r.outlet ?? (known?.size === 1 ? [...known][0] : null) };
  };
}

// 기자 한 사람의 만남 한 번이 한 줄
export function meetingsOf(events) {
  const resolve = resolver(events);
  return events.flatMap((event) => {
    const everyone = event.reporters.map(resolve);
    return everyone.map((person) => ({ person, event, companions: everyone.filter((p) => idOf(p) !== idOf(person)) }));
  });
}

function tally(list) {
  const people = new Map();
  for (const { person, event } of list) {
    const p = people.get(idOf(person)) ?? { ...person, count: 0, last: '' };
    p.count++;
    if (event.day > p.last) p.last = event.day;
    people.set(idOf(person), p);
  }
  return [...people.values()].sort((a, b) => b.count - a.count || b.last.localeCompare(a.last) || a.name.localeCompare(b.name, 'ko'));
}

export const summarize = (events) => ({ people: tally(meetingsOf(events)), unnamed: events.filter((e) => !e.reporters.length) });

// 언론사 미상으로 골랐는데 그 뒤에 언론사가 밝혀졌으면 그 사람으로 바꾼다.
export const settle = (events, person) => resolver(events)(person);

// nameOnly: 이름은 적혀 있지만 이 기자인지 알 수 없는 일정
export function personReport(events, person, found = []) {
  const all = meetingsOf(events);
  const meetings = all.filter((m) => idOf(m.person) === idOf(person));
  const sure = new Set(all.filter((m) => m.person.name === person.name).map((m) => eventKey(m.event)));
  const nameOnly = merge(events, found).filter((e) => !sure.has(eventKey(e)) && `${e.content}\n${e.note}`.includes(person.name));
  const companions = tally(meetings.flatMap((m) => m.companions.map((c) => ({ person: c, event: m.event }))));
  return { meetings, nameOnly, companions };
}
