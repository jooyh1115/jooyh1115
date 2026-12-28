const $ = (id) => document.getElementById(id);
const form = $('form');
const f = form.elements;
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const year = new Date().getFullYear();
f.from.value = `${year}-01-01`;
f.to.value = `${year}-12-31`;
f.id.value = localStorage.getItem('id') ?? '';

function say(text, error = false) {
  $('status').textContent = text;
  $('status').className = error ? 'error' : '';
}

async function post(path, data) {
  const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) })
    .catch(() => { throw new Error('앱이 꺼져 있습니다. 실행 창을 다시 여세요.'); });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error);
  return body;
}

// 띄어쓰기를 무시하고 찾으므로 표시할 때도 글자 사이의 공백을 허용한다.
function highlight(cell, text, keywords) {
  const pattern = keywords.map((k) => [...k.replace(/\s/g, '')].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*')).join('|');
  const parts = text.split(new RegExp(`(${pattern})`, 'gi'));
  cell.append(...parts.map((p, i) => {
    if (i % 2 === 0) return p;
    const mark = document.createElement('mark');
    mark.textContent = p;
    return mark;
  }));
}

function render(q, result) {
  const summary = [
    ['키워드', q.keywords.join(q.mode === 'and' ? ' AND ' : ' OR ')],
    ['기간', `${q.from} ~ ${q.to}`],
    ['결과', `${result.records.length}건`],
    ['작성일', iso(new Date())],
  ];
  $('summary').replaceChildren(...summary.flatMap(([k, v]) => {
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = k;
    dd.textContent = v;
    return [dt, dd];
  }));
  $('rows').replaceChildren(...result.records.map((r, i) => {
    const tr = document.createElement('tr');
    const cells = [['번호', String(i + 1)], ['일시', r.date], ['장소', r.place], ['내용', r.content], ['비고', r.note], ['담당자', r.person]];
    for (const [label, value] of cells) {
      const td = document.createElement('td');
      td.dataset.label = label;
      if (label === '번호') td.textContent = value;
      else if (value) highlight(td, value, q.keywords);
      tr.append(td);
    }
    return tr;
  }));
  $('report').hidden = !result.records.length;
}

async function run(work) {
  const buttons = [$('go'), $('structure')];
  buttons.forEach((b) => { b.disabled = true; });
  const password = f.password.value;
  f.password.value = ''; // 비밀번호는 매번 새로 받는다
  localStorage.setItem('id', f.id.value);
  try {
    await work(password);
  } catch (e) {
    say(e.message, true);
  }
  buttons.forEach((b) => { b.disabled = false; });
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const q = {
    keywords: [f.k1.value, f.k2.value, f.k3.value].map((k) => k.trim()).filter(Boolean),
    mode: f.mode.value, from: f.from.value, to: f.to.value, id: f.id.value,
  };
  $('report').hidden = true;
  $('structure').hidden = true;
  say('일정을 모으고 있습니다. 기간이 길면 1분 넘게 걸릴 수 있습니다.');
  run(async (password) => {
    const result = await post('/api/search', { ...q, password });
    render(q, result);
    $('structure').hidden = result.recognized && result.monthly;
    if (!result.recognized) return say('로그인했지만 일정 표를 읽지 못했습니다. 비밀번호를 다시 넣고 아래 버튼으로 구조 파일을 만들어 개발자(Claude)에게 보내 주세요. 글자와 숫자는 가려집니다.', true);
    const notes = [`일정 ${result.total}건 중 ${result.records.length}건을 찾았습니다.`];
    if (!result.monthly) notes.push('달을 넘기는 방법을 찾지 못해, 처음 보이는 화면의 일정만 검색했습니다.');
    if (result.truncated) notes.push('일정이 너무 많아 일부만 읽었습니다. 기간을 줄여 주세요.');
    say(notes.join(' '), !result.monthly || result.truncated);
  });
});

$('structure').addEventListener('click', () => {
  if (!f.password.value) { say('비밀번호를 다시 입력한 뒤 눌러 주세요.', true); return f.password.focus(); }
  run(async (password) => {
    const { text } = await post('/api/structure', { id: f.id.value, password });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    a.download = 'schedule-structure.txt';
    a.click();
    say('schedule-structure.txt 파일을 저장했습니다. 보내기 전에 열어서 가려졌는지 확인하세요.');
  });
});

$('print').addEventListener('click', () => print());
