import { parse } from 'node-html-parser';

// 사이트의 항목 이름 → 보고서의 항목
const LABELS = {
  date: /^(일시|날짜|일자|일정일|행사일시?|기간|시작일시?|일시\/시간)$/,
  time: /^(시간|시각)$/,
  place: /^(장소|위치|행사장소|곳)$/,
  content: /^(내용|일정|일정명|제목|행사명|행사|일정내용|상세내용|세부내용)$/,
  note: /^(비고|메모|참고|기타|특이사항)$/,
  person: /^(담당자?|담당자명|작성자|참석자|수행자?)$/,
};
export const FIELDS = ['date', 'place', 'content', 'note', 'person'];

export const fieldOf = (label) => {
  const key = label.replace(/[\s:：*]/g, '');
  return Object.keys(LABELS).find((f) => LABELS[f].test(key));
};

export const textOf = (node) => parse(node.innerHTML.replace(/<br\s*\/?>/gi, '\n').replace(/<(script|style)[\s\S]*?<\/\1>/gi, ''))
  .textContent.replace(/&nbsp;|\u00a0/g, ' ').replace(/[ \t\r]+/g, ' ').replace(/ *\n\s*/g, '\n').trim();

function record(pairs) {
  const r = { date: '', time: '', place: '', content: '', note: '', person: '' };
  for (const [field, value] of pairs) {
    if (field && value && !r[field].split('\n').includes(value)) r[field] = r[field] ? `${r[field]}\n${value}` : value;
  }
  const { time, ...rest } = r;
  if (time) rest.date = rest.date ? `${rest.date} ${time}` : time;
  return rest;
}

const cellsOf = (row) => row.childNodes.filter((n) => /^(td|th)$/i.test(n.rawTagName ?? ''));

// 머리글이 있는 목록 표와 '항목: 값' 꼴의 상세 표를 모두 읽는다.
export function extract(dom) {
  const out = [];
  for (const table of dom.querySelectorAll('table')) {
    if (table.querySelector('table')) continue; // 배치용 바깥 표
    const rows = table.querySelectorAll('tr').map(cellsOf).filter((c) => c.length);
    const head = rows.findIndex((cells) => new Set(cells.map((c) => fieldOf(textOf(c))).filter(Boolean)).size >= 2
      && cells.every((c) => textOf(c).length <= 12));
    const pairs = rows.flatMap((cells) => cells.slice(0, -1).map((c, i) => [fieldOf(textOf(c)), textOf(cells[i + 1])]).filter(([f]) => f));
    const isList = head >= 0 && rows.length > head + 1 && rows[head + 1].every((c) => !fieldOf(textOf(c)));
    if (isList) {
      const fields = rows[head].map((c) => fieldOf(textOf(c)));
      let lastDate = '';
      for (const cells of rows.slice(head + 1)) {
        if (cells.length !== fields.length) continue;
        const r = record(fields.map((f, i) => [f, textOf(cells[i])]));
        if (!r.date) r.date = lastDate; // 같은 날의 둘째 일정은 날짜를 비워 두기도 한다
        lastDate = r.date;
        if (r.content || r.place) out.push(r);
      }
    } else if (new Set(pairs.map(([f]) => f)).size >= 2) {
      out.push(record(pairs));
    }
  }
  return out;
}
