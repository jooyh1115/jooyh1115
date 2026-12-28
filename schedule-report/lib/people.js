const day = (e) => e.day || e.date;
const FIELDS = ['content', 'note', 'person', 'place'];

// 이름별로 언론사(많이 나온 순), 만난 횟수, 최근 날짜
function tally(events, skip) {
  const people = new Map();
  for (const e of events) {
    for (const { name, outlet } of e.reporters) {
      if (name === skip) continue;
      const p = people.get(name) ?? { name, outlets: new Map(), count: 0, last: '' };
      p.count++;
      if (outlet) p.outlets.set(outlet, (p.outlets.get(outlet) ?? 0) + 1);
      if (day(e) > p.last) p.last = day(e);
      people.set(name, p);
    }
  }
  return [...people.values()]
    .map((p) => ({ ...p, outlets: [...p.outlets].sort((a, b) => b[1] - a[1]).map(([o]) => o) }))
    .sort((a, b) => b.count - a.count || b.last.localeCompare(a.last) || a.name.localeCompare(b.name, 'ko'));
}

export const summarize = (events) => ({ people: tally(events), unnamed: events.filter((e) => !e.reporters.length) });

export function personReport(events, name) {
  const all = new Map(tally(events).map((p) => [p.name, p]));
  // 형식을 못 읽었어도 본문에 이름이 있으면 함께한 일정으로 본다.
  const mine = events.filter((e) => e.reporters.some((r) => r.name === name)
    || (name.length >= 3 && FIELDS.some((f) => e[f].replace(/\s/g, '').includes(name))));
  // 동석한 날에 언론사를 안 적었어도 다른 날 적힌 언론사를 쓴다.
  const companions = tally(mine, name).map((c) => ({ ...c, outlets: c.outlets.length ? c.outlets : all.get(c.name).outlets }));
  return { name, outlets: all.get(name)?.outlets ?? [], events: mine, companions };
}
