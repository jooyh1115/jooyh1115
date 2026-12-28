import { Client, login } from '../lib/client.js';
import { personReport, summarize } from '../lib/people.js';
import { pressEvents } from '../lib/reporters.js';
import { search } from '../lib/search.js';
import { collect, structure } from '../lib/site.js';
import { busy, print, saveText, send } from './native.js';

const SITE = 'http://citizenyty.nayana.kr/m/';
const $ = (id) => document.getElementById(id);
const form = $('form');
const f = form.elements;
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const thisYear = new Date().getFullYear();
f.from.value = `${thisYear}-01-01`;
f.to.value = `${thisYear}-12-31`;
f.id.value = localStorage.getItem('id') ?? '';

let press = null; // { events, period } 불러온 기자 일정
let person = null; // 보고 있는 기자

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function say(text, error = false) {
  $('status').textContent = text;
  $('status').className = error ? 'error' : '';
}

// 띄어쓰기를 무시하고 찾으므로 표시할 때도 글자 사이의 공백을 허용한다.
function highlight(text, words) {
  if (!text || !words.length) return [text];
  const pattern = words.map((k) => [...k.replace(/\s/g, '')].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*')).join('|');
  return text.split(new RegExp(`(${pattern})`, 'gi')).map((p, i) => (i % 2 ? el('mark', {}, p) : p));
}

const COLUMNS = [['date', '일시'], ['place', '장소'], ['content', '내용'], ['note', '비고'], ['person', '담당자']];
function eventTable(events, words) {
  const cell = (r, [key, label]) => {
    const td = el('td', {}, ...highlight(r[key], words).filter(Boolean));
    td.dataset.label = label;
    return td;
  };
  return el('table', {},
    el('thead', {}, el('tr', {}, ...COLUMNS.map(([, label]) => el('th', {}, label)))),
    el('tbody', {}, ...events.map((r) => el('tr', {}, ...COLUMNS.map((c) => cell(r, c))))));
}

function show(title, summary, ...body) {
  $('title').textContent = title;
  $('summary').replaceChildren(...summary.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]));
  $('body').replaceChildren(...body);
  $('report').hidden = false;
}

const outletText = (outlets) => outlets.join(', ') || '언론사 미상';
const peopleList = (people) => el('ul', { className: 'people' }, ...people.map((p) => el('li', {},
  el('button', { type: 'button', onclick: () => openPerson(p.name) },
    el('strong', {}, p.name), el('span', { className: 'count' }, `${p.count}회`),
    el('small', {}, outletText(p.outlets)), el('small', {}, `최근 ${p.last}`)))));

function openPerson(name) {
  person = name;
  renderPress();
  $('report').scrollIntoView();
  $('title').focus({ preventScroll: true });
}

function closePerson() {
  person = null;
  renderPress();
  $('report').scrollIntoView();
}

function renderPress() {
  $('finder').hidden = Boolean(person);
  $('back').hidden = !person;
  if (person) {
    const r = personReport(press.events, person);
    return show(`${person} 기자`, [['언론사', outletText(r.outlets)], ['기간', press.period], ['함께한 일정', `${r.events.length}건`]],
      el('h3', {}, '함께 만난 기자'),
      r.companions.length ? peopleList(r.companions) : el('p', {}, '함께 적힌 다른 기자가 없습니다.'),
      el('h3', {}, '함께한 일정'), eventTable(r.events, [person]));
  }
  const { people, unnamed } = summarize(press.events);
  const query = $('find').value.replace(/\s/g, '').toLowerCase();
  const matched = people.filter((p) => !query || [p.name, ...p.outlets].some((s) => s.toLowerCase().includes(query)));
  const body = [];
  if (matched.length) body.push(peopleList(matched));
  if (query && !matched.length) {
    const events = search(press.events, [query]);
    body.push(el('p', {}, events.length ? '기자 이름으로 알아보지는 못했지만, 이 말이 적힌 일정이 있습니다.' : '찾는 기자가 없습니다. 기간을 넓혀 다시 불러와 보세요.'));
    if (events.length) body.push(eventTable(events, [query]));
  }
  if (!query && unnamed.length) body.push(el('h3', {}, `기자 이름을 알아보지 못한 일정 ${unnamed.length}건`), eventTable(unnamed, ['기자', '꾸미']));
  show('만난 기자', [['기간', press.period], ['일정', `${press.events.length}건`], ['기자', query ? `${people.length}명 중 ${matched.length}명` : `${people.length}명`]], ...body);
}

async function run(work) {
  if (!f.password.value) { say('비밀번호를 입력하세요.', true); return f.password.focus(); }
  const buttons = [$('go'), $('structure')];
  buttons.forEach((b) => { b.disabled = true; });
  const password = f.password.value;
  f.password.value = ''; // 비밀번호는 매번 새로 받는다
  document.activeElement.blur();
  localStorage.setItem('id', f.id.value.trim());
  say('일정 사이트에 로그인하고 있습니다.');
  busy(true);
  try {
    const client = new Client(SITE, send);
    await work(client, await login(client, f.id.value.trim(), password));
  } catch (e) {
    say(e.message, true);
  }
  busy(false);
  buttons.forEach((b) => { b.disabled = false; });
}

const kindChanged = () => {
  const isPress = f.kind.value === 'press';
  $('keywords').hidden = isPress;
  $('presshelp').hidden = !isPress;
};
f.kind.forEach((r) => r.addEventListener('change', kindChanged));
kindChanged();

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const kind = f.kind.value;
  const mode = f.mode.value;
  const keywords = [f.k1, f.k2, f.k3].map((k) => k.value.trim()).filter(Boolean);
  const range = { from: f.from.value, to: f.to.value };
  if (kind === 'keyword' && !keywords.length) { say('키워드를 하나 이상 입력하세요.', true); return f.k1.focus(); }
  if (range.from > range.to) return say('종료일이 시작일보다 빠릅니다.', true);
  if (Date.parse(range.to) - Date.parse(range.from) > 10 * 366 * 86_400_000) return say('기간은 10년까지 고를 수 있습니다.', true);
  run(async (client, home) => {
    $('report').hidden = true;
    $('structure').hidden = true;
    say('일정을 모으고 있습니다.');
    const all = await collect(client, home, { ...range, progress: (n, total) => say(`일정을 읽고 있습니다. ${total}건 중 ${n}건`) });
    $('structure').hidden = all.recognized && all.monthly;
    if (!all.recognized) return say('로그인했지만 일정을 읽지 못했습니다. 비밀번호를 다시 넣고 아래 버튼으로 구조 파일을 만들어 Claude에게 보내 주세요. 한글과 숫자는 가려집니다.', true);

    const period = `${range.from} ~ ${range.to}`;
    let count;
    press = null;
    person = null;
    if (kind === 'press') {
      press = { events: pressEvents(all.records), period };
      count = press.events.length;
      $('find').value = '';
      if (count) renderPress();
    } else {
      const records = search(all.records, keywords, mode);
      count = records.length;
      $('finder').hidden = true;
      $('back').hidden = true;
      if (count) show('일정 보고서', [['키워드', keywords.join(mode === 'and' ? ' AND ' : ' OR ')], ['기간', period], ['결과', `${count}건`], ['작성일', iso(new Date())]], eventTable(records, keywords));
    }
    const notes = [`일정 ${all.records.length}건 중 ${count}건을 찾았습니다.`];
    if (!all.monthly) notes.push('달을 넘기는 방법을 찾지 못해, 처음 보이는 화면의 일정만 살폈습니다.');
    if (all.truncated) notes.push('일정이 너무 많아 일부만 읽었습니다. 기간을 줄여 주세요.');
    say(notes.join(' '), !all.monthly || all.truncated);
    if (count) $('report').scrollIntoView();
  });
});

$('structure').addEventListener('click', () => run(async (client, home) => {
  saveText('schedule-structure.txt', await structure(client, home));
  say('저장할 곳을 고르세요. 보내기 전에 파일을 열어 가려졌는지 확인하세요.');
}));
$('find').addEventListener('input', renderPress);
$('back').addEventListener('click', closePerson);
$('print').addEventListener('click', () => print($('title').textContent));

// 휴대폰의 뒤로 가기: 처리했으면 true
window.appBack = () => {
  if (!person || $('report').hidden) return false;
  closePerson();
  return true;
};
