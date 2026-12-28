import { Client } from '../lib/client.js';
import { keywordBook, pressBook } from '../lib/export.js';
import { idOf, label, merge, personReport, settle, summarize } from '../lib/people.js';
import { pressEvents, withReporters } from '../lib/reporters.js';
import { find, hasAll, openSearch, structure, UnreadableError } from '../lib/site.js';
import { busy, saveFile, send, siteLogin } from './native.js';

const SITE = 'http://citizenyty.nayana.kr/m/';
const $ = (id) => document.getElementById(id);
const form = $('form');
const f = form.elements;
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
f.id.value = localStorage.getItem('id') ?? '';

let session = null; // { client, page, range } 로그인된 연결. 앱을 닫으면 사라진다
let failed = null; // 화면을 못 읽은 연결
let press = null; // 기자·꾸미 일정 (키워드 보고서일 때는 null)
let records = null; // 키워드로 찾은 일정
let person = null; // 고른 기자 { name, outlet }
const found = new Map(); // 이름 → 그 이름으로 사이트를 검색해 찾은 일정
const wide = matchMedia('(min-width: 600px)');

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

function noteCell(text, words) {
  const parts = highlight(text, words).filter(Boolean);
  if (text.length <= 120 && text.split('\n').length <= 4) return parts;
  const box = el('div', { className: 'note' }, ...parts);
  const toggle = el('button', { type: 'button', className: 'toggle', onclick: () => { toggle.textContent = box.classList.toggle('open') ? '접기' : '모두 보기'; } }, '모두 보기');
  return [box, toggle];
}

function table(className, labels, rows) {
  return el('table', { className }, el('thead', {}, el('tr', {}, ...labels.map((l) => el('th', {}, l)))),
    el('tbody', {}, ...rows.map((cells) => el('tr', {}, ...cells.map((content, i) => {
      const td = el('td', {}, ...content.filter(Boolean));
      td.dataset.label = labels[i];
      return td;
    })))));
}

const statusTag = (e) => e.status && el('span', { className: 'status' }, ` [${e.status}]`);
const eventTable = (events, words) => table('events', ['일시', '장소', '내용', '비고', '담당자'], events.map((e) => [
  [e.date], highlight(e.place, words), [...highlight(e.content, words), statusTag(e)], noteCell(e.note, words), highlight(e.person, words)]));

function meetingTable(meetings) {
  const node = table('meetings', ['이름', '만난 날짜', '장소', '같이 만난 사람', '배석자'], meetings.map(({ person: p, event: e, companions }) => [
    [p.name], [e.date], [e.place], [companions.map(label).join(', ')], [e.attendees.join(', ')]]));
  // 줄마다 원래 일정 내용을 펼쳐 볼 수 있게 한다.
  [...node.tBodies[0].rows].forEach((row, i) => {
    const e = meetings[i].event;
    const button = el('button', { type: 'button', className: 'toggle', onclick() {
      const open = row.classList.toggle('open');
      button.textContent = open ? '접기' : '내용 보기';
      if (!open) return row.nextSibling.remove();
      const more = el('td', { className: 'full', colSpan: 5 }, el('strong', {}, e.content), statusTag(e) || '', e.note ? '\n' : '', ...highlight(e.note, [meetings[i].person.name]));
      row.after(el('tr', {}, more));
    } }, '내용 보기');
    row.cells[1].append('\n', button);
  });
  return node;
}

const periodText = ({ from, to }) => (from || to ? `${from || '처음'} ~ ${to || '끝'}` : '전체 기간');
const outletText = (p) => p.outlet ?? '언론사 미상';
const peopleList = (people, period = true) => el('ul', { className: 'people' }, ...people.map((p) => {
  const button = el('button', { type: 'button', onclick: () => openPerson(p) },
    el('strong', {}, p.name), el('span', { className: 'count' }, `${p.count}회`),
    el('small', {}, outletText(p)), el('small', {}, period ? p.last : ''));
  if (person && idOf(person) === idOf(p)) button.setAttribute('aria-current', 'true');
  return el('li', {}, button);
}));

function showDetail(title, summary, ...body) {
  $('title').textContent = title;
  $('summary').textContent = summary;
  $('more').textContent = '';
  $('body').replaceChildren(...body);
}

const backLabel = () => { $('back').textContent = press && !wide.matches && $('report').classList.contains('picked') ? '기자 목록' : '다시 검색'; };

function picked(on) {
  $('report').classList.toggle('picked', on);
  backLabel();
}

function renderList() {
  const { people, unnamed } = summarize(press);
  const typed = $('find').value.trim();
  const query = typed.replace(/\s/g, '').toLowerCase();
  const matched = people.filter((p) => !query || [p.name, p.outlet ?? ''].some((s) => s.toLowerCase().includes(query)));
  const body = [];
  if (matched.length) body.push(peopleList(matched));
  else if (query) body.push(el('p', {}, '기자 목록에 없는 이름입니다.'), el('button', { type: 'button', className: 'lookup', onclick: () => openPerson({ name: typed, outlet: null }) }, `일정 전체에서 ‘${typed}’ 찾기`));
  if (!query && unnamed.length) body.push(el('button', { type: 'button', className: 'plain unnamed', onclick: openUnnamed }, `이름을 못 찾은 일정 ${unnamed.length}건`));
  $('count').textContent = `${periodText(session.range)}, 기자 ${query ? `${matched.length}/` : ''}${people.length}명`;
  $('names').replaceChildren(...body);
}

function openUnnamed() {
  person = null;
  renderList();
  const { unnamed } = summarize(press);
  showDetail('이름을 못 찾은 일정', `기자나 꾸미가 적혀 있지만 누구인지 알아보지 못한 ${unnamed.length}건`, eventTable(unnamed, ['기자', '꾸미']));
  picked(true);
  $('detail').scrollTop = 0;
}

function renderPerson() {
  const r = personReport(press, person, found.get(person.name));
  const body = [];
  if (r.meetings.length) body.push(meetingTable(r.meetings));
  if (r.companions.length) body.push(el('h3', {}, '함께 만난 기자'), peopleList(r.companions));
  if (r.nameOnly.length) body.push(el('h3', {}, `이름만 적힌 일정 ${r.nameOnly.length}건`), el('p', {}, '기자라고 적혀 있지 않아 동명이인일 수 있습니다.'), eventTable(r.nameOnly, [person.name]));
  showDetail(r.meetings.length ? `${person.name} 기자` : person.name, `${outletText(person)}, 만남 ${r.meetings.length}회`, ...body);
}

async function openPerson(p, pick = true) {
  const { client, page, range } = session;
  const { name } = p;
  person = { name, outlet: p.outlet };
  renderList();
  renderPerson();
  if (pick) picked(true);
  $('detail').scrollTop = 0;
  if (pick) $('title').focus({ preventScroll: true });
  if (found.has(name)) return;
  // '기자'라는 말 없이 이름만 적힌 일정도 있어 이름으로 한 번 더 검색한다.
  $('more').textContent = `${name} 이름으로 더 찾고 있습니다.`;
  try {
    const more = withReporters((await find(client, page, [name], range)).filter((r) => r.status !== '취소'));
    if (session.client !== client) return;
    found.set(name, more);
    press = merge(press, more.filter((e) => e.reporters.some((r) => r.name === name)));
    if (person) person = settle(press, person);
    renderList();
    if (person?.name === name) renderPerson();
  } catch (e) {
    if (person?.name === name) $('more').textContent = `이름으로 더 찾지 못했습니다. ${e.message}`;
  }
}

function openReport() {
  form.hidden = true;
  $('report').hidden = false;
  $('report').classList.toggle('press', Boolean(press));
}

// 내역 → 기자 목록 → 검색 화면. 처리했으면 true
function goBack() {
  if ($('report').hidden) return false;
  if (press && !wide.matches && $('report').classList.contains('picked')) {
    picked(false);
    return true;
  }
  $('report').hidden = true;
  form.hidden = false;
  say('');
  return true;
}

async function run(work) {
  const password = f.password.value;
  document.activeElement.blur();
  localStorage.setItem('id', f.id.value.trim());
  $('go').disabled = true;
  $('structure').hidden = true;
  say('일정 사이트에 로그인하고 있습니다.');
  busy(true);
  failed = null;
  const client = new Client(SITE, send);
  try {
    const login = await siteLogin(f.id.value.trim(), password);
    f.password.value = ''; // 로그인되면 지우고 다음에 새로 받는다
    client.adopt(login);
    say('일정검색 화면을 찾고 있습니다.');
    const home = await client.request(login.url);
    const page = await openSearch(client, home);
    say('일정을 찾고 있습니다. 일정이 많으면 시간이 걸립니다.');
    await work(client, page);
  } catch (e) {
    const unreadable = e instanceof UnreadableError;
    if (unreadable) failed = client;
    $('structure').hidden = !failed;
    say(unreadable ? `${e.message} 아래 버튼으로 구조 파일을 만들어 Claude에게 보내 주세요. 한글과 숫자는 가려집니다.` : e.message, true);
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
    found.clear();
    if (kind === 'press') {
      press = pressEvents(await find(client, page, ['기자', '꾸미'], range));
      records = null;
      if (!press.length) return say('기자나 꾸미가 적힌 일정이 없습니다.');
      $('find').value = '';
      picked(false);
      openReport();
      renderList();
      $('list').scrollTop = 0;
      const [first] = summarize(press).people;
      if (!first) openUnnamed(); else if (wide.matches) openPerson(first, false); else showDetail('', '');
    } else {
      // AND는 한 단어로 찾은 뒤 나머지 단어까지 든 것만 남긴다.
      records = mode === 'and'
        ? (await find(client, page, keywords.slice(0, 1), range)).filter((r) => hasAll(r, keywords))
        : await find(client, page, keywords, range);
      press = null;
      if (!records.length) return say('조건에 맞는 일정이 없습니다.');
      picked(true);
      openReport();
      showDetail(keywords.join(mode === 'and' ? ' AND ' : ' OR '), `${periodText(range)}, ${records.length}건`, eventTable(records, keywords));
      $('detail').scrollTop = 0;
    }
    say('');
  });
});

$('structure').addEventListener('click', () => {
  saveFile('schedule-structure.txt', 'text/plain', new TextEncoder().encode(structure(failed)));
  say('저장할 곳을 고르세요. 보내기 전에 파일을 열어 가려졌는지 확인하세요.');
});
$('find').addEventListener('input', renderList);
$('reveal').addEventListener('change', (e) => { f.password.type = e.target.checked ? 'text' : 'password'; });
$('back').addEventListener('click', goBack);
$('export').addEventListener('click', () => saveFile(`${press ? '기자 만남' : '일정 보고서'} ${iso(new Date())}.xlsx`,
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', press ? pressBook(press) : keywordBook(records)));
// 목록만 보다가 화면을 펼치면 오른쪽이 비지 않게 첫 기자를 보여 준다.
wide.addEventListener('change', () => {
  backLabel();
  if (!wide.matches || !press || person || $('report').hidden || $('report').classList.contains('picked')) return;
  const [first] = summarize(press).people;
  if (first) openPerson(first, false);
});

// 휴대폰의 뒤로 가기
window.appBack = goBack;
