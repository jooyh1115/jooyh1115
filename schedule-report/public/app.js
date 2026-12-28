import { Client, login, LoginError } from '../lib/client.js';
import { personReport, summarize } from '../lib/people.js';
import { pressEvents, withReporters } from '../lib/reporters.js';
import { find, hasAll, openSearch, structure, UnreadableError } from '../lib/site.js';
import { busy, print, saveText, send } from './native.js';

const SITE = 'http://citizenyty.nayana.kr/m/';
const $ = (id) => document.getElementById(id);
const form = $('form');
const f = form.elements;
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
f.id.value = localStorage.getItem('id') ?? '';

let session = null; // { client, page, range } 로그인된 연결. 앱을 닫으면 사라진다
let press = null; // 기자·꾸미 일정
let failed = null; // 화면을 못 읽은 연결
let person = null; // 보고 있는 기자
const extra = new Map(); // 기자 이름 → 그 이름으로 사이트를 검색해 더 찾은 일정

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
    const td = el('td');
    td.dataset.label = label;
    const parts = highlight(r[key], words).filter(Boolean);
    if (key === 'note' && (r.note.length > 120 || r.note.split('\n').length > 4)) {
      const text = el('div', { className: 'note' }, ...parts);
      const toggle = el('button', { type: 'button', className: 'toggle', onclick: () => { toggle.textContent = text.classList.toggle('open') ? '접기' : '모두 보기'; } }, '모두 보기');
      td.append(text, toggle);
    } else td.append(...parts);
    if (key === 'content' && r.status) td.append(el('span', { className: 'status' }, `[${r.status}]`));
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
  $('more').textContent = '';
  $('report').hidden = false;
}

const periodText = ({ from, to }) => (from || to ? `${from || '처음'} ~ ${to || '끝'}` : '전체 기간');

const outletText = (outlets) => outlets.join(', ') || '언론사 미상';
const peopleList = (people) => el('ul', { className: 'people' }, ...people.map((p) => el('li', {},
  el('button', { type: 'button', onclick: () => openPerson(p.name) },
    el('strong', {}, p.name), el('span', { className: 'count' }, `${p.count}회`),
    el('small', {}, outletText(p.outlets)), el('small', {}, `최근 ${p.last}`)))));

async function openPerson(name) {
  person = name;
  renderPress();
  $('report').scrollIntoView();
  $('title').focus({ preventScroll: true });
  if (extra.has(name)) return;
  // '기자'라는 말 없이 이름만 적힌 일정도 있어 이름으로 한 번 더 검색한다.
  const { client, page, range } = session;
  $('more').textContent = `${name} 이름으로 더 찾고 있습니다.`;
  try {
    const records = await find(client, page, [name], range);
    if (session.client !== client) return;
    extra.set(name, withReporters(records.filter((r) => r.status !== '취소')));
    if (person === name) renderPress();
  } catch (e) {
    if (person === name) $('more').textContent = `이름으로 더 찾지 못했습니다. ${e.message}`;
  }
}

function closePerson() {
  person = null;
  renderPress();
  $('report').scrollIntoView();
}

const eventKey = (e) => `${e.date}|${e.content}|${e.note}`;

function renderPress() {
  $('finder').hidden = Boolean(person);
  $('back').hidden = !person;
  const period = periodText(session.range);
  if (person) {
    const events = [...new Map([...press, ...(extra.get(person) ?? [])].map((e) => [eventKey(e), e])).values()].sort((a, b) => b.date.localeCompare(a.date));
    const r = personReport(events, person);
    return show(r.outlets.length || press.some((e) => e.reporters.some((p) => p.name === person)) ? `${person} 기자` : person,
      [['언론사', outletText(r.outlets)], ['기간', period], ['함께한 일정', `${r.events.length}건`]],
      el('h3', {}, '함께 만난 기자'),
      r.companions.length ? peopleList(r.companions) : el('p', {}, '함께 적힌 다른 기자가 없습니다.'),
      el('h3', {}, '함께한 일정'), eventTable(r.events, [person]));
  }
  const { people, unnamed } = summarize(press);
  const typed = $('find').value.trim();
  const query = typed.replace(/\s/g, '').toLowerCase();
  const matched = people.filter((p) => !query || [p.name, ...p.outlets].some((s) => s.toLowerCase().includes(query)));
  const body = [];
  if (matched.length) body.push(peopleList(matched));
  if (query && !matched.length) {
    body.push(el('p', {}, '기자 목록에 없는 이름입니다.'),
      el('button', { type: 'button', className: 'lookup', onclick: () => openPerson(typed) }, `일정 전체에서 ‘${typed}’ 찾기`));
  }
  if (!query && unnamed.length) body.push(el('details', {}, el('summary', {}, `기자 이름을 알아보지 못한 일정 ${unnamed.length}건`), eventTable(unnamed, ['기자', '꾸미'])));
  show('만난 기자', [['기간', period], ['일정', `${press.length}건`], ['기자', query ? `${people.length}명 중 ${matched.length}명` : `${people.length}명`]], ...body);
}

async function run(work) {
  if (!f.password.value) { say('비밀번호를 입력하세요.', true); return f.password.focus(); }
  const password = f.password.value;
  document.activeElement.blur();
  localStorage.setItem('id', f.id.value.trim());
  $('go').disabled = true;
  $('structure').hidden = true;
  $('report').hidden = true;
  say('일정 사이트에 로그인하고 있습니다.');
  busy(true);
  failed = null;
  const client = new Client(SITE, send);
  try {
    const home = await login(client, f.id.value.trim(), password);
    f.password.value = ''; // 로그인되면 지우고 다음에 새로 받는다
    const page = await openSearch(client, home);
    say('일정을 찾고 있습니다. 일정이 많으면 시간이 걸립니다.');
    await work(client, page);
  } catch (e) {
    const unreadable = e instanceof UnreadableError;
    const refused = e instanceof LoginError;
    if (unreadable || refused) failed = client;
    $('structure').hidden = !failed;
    say(refused ? `${e.message} 맞게 넣었는데도 안 되면 아래 버튼으로 구조 파일을 만들어 Claude에게 보내 주세요. 비밀번호는 들어가지 않습니다.` : unreadable ? `${e.message} 아래 버튼으로 구조 파일을 만들어 Claude에게 보내 주세요. 한글과 숫자는 가려집니다.` : e.message, true);
  }
  busy(false);
  $('go').disabled = false;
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
  if (range.from && range.to && range.from > range.to) return say('종료일이 시작일보다 빠릅니다.', true);
  run(async (client, page) => {
    session = { client, page, range };
    person = null;
    extra.clear();
    if (kind === 'press') {
      press = pressEvents(await find(client, page, ['기자', '꾸미'], range));
      $('find').value = '';
      say(press.length ? '' : '기자나 꾸미가 적힌 일정이 없습니다.');
      if (press.length) renderPress();
    } else {
      // AND는 한 단어로 찾은 뒤 나머지 단어까지 든 것만 남긴다.
      const records = mode === 'and'
        ? (await find(client, page, keywords.slice(0, 1), range)).filter((r) => hasAll(r, keywords))
        : await find(client, page, keywords, range);
      $('finder').hidden = true;
      $('back').hidden = true;
      say(records.length ? '' : '조건에 맞는 일정이 없습니다.');
      if (records.length) show('일정 보고서', [['키워드', keywords.join(mode === 'and' ? ' AND ' : ' OR ')], ['기간', periodText(range)], ['결과', `${records.length}건`], ['작성일', iso(new Date())]], eventTable(records, keywords));
    }
    if (!$('report').hidden) $('report').scrollIntoView();
  });
});

$('structure').addEventListener('click', () => {
  saveText('schedule-structure.txt', structure(failed));
  say('저장할 곳을 고르세요. 보내기 전에 파일을 열어 가려졌는지 확인하세요.');
});
$('find').addEventListener('input', renderPress);
$('reveal').addEventListener('change', (e) => { f.password.type = e.target.checked ? 'text' : 'password'; });
$('back').addEventListener('click', closePerson);
$('print').addEventListener('click', () => print($('title').textContent));

// 휴대폰의 뒤로 가기: 처리했으면 true
window.appBack = () => {
  if (!person || $('report').hidden) return false;
  closePerson();
  return true;
};
