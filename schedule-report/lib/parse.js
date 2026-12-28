const ENTITIES = { nbsp: ' ', lt: '<', gt: '>', quot: '"', apos: "'", amp: '&', middot: '·' };
const CATEGORY = /^\[\s*(외부행사|공개일정|비공개일정|개인일정|보안일정)\s*\]\s*/;
const STATUS = /\s*\[\s*(미정|확정|검토중?|보류|참고|취소)\s*\]\s*$/;
const REGISTRANT = /등록자\s*:\s*(.*)$/;

// 옛 HTML은 태그가 어긋나 있어 DOM 대신 화면에 보이는 줄 단위로 읽는다.
export function linesOf(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|head|select|textarea)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/<\/?(br|p|div|tr|td|th|table|li|ul|ol|dl|dt|dd|h\d|hr|form|pre|blockquote|center)\b[^>]*>/gi, '\n')
    .replace(/<\/?[a-z][^>]*>/gi, '') // '<아침 뉴스>'처럼 본문에 쓴 꺾쇠는 남긴다
    .replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec, hex, name) => (dec || hex
      ? String.fromCodePoint(Math.min(dec ? Number(dec) : parseInt(hex, 16), 0x10ffff)) : ENTITIES[name.toLowerCase()] ?? all))
    .split('\n').map((l) => l.replace(/[\s\u00a0]+/g, ' ').trim());
}

// '뉴스(생방) (방송국(본관) 17층)' → 제목과 장소. 장소는 띄어 쓴 마지막 괄호다.
function splitPlace(text) {
  if (!text.endsWith(')')) return [text, ''];
  let depth = 0;
  for (let i = text.length - 1; i >= 0; i--) {
    if (text[i] === ')') depth++;
    if (text[i] === '(' && --depth === 0) {
      return text[i - 1] === ' ' ? [text.slice(0, i).trim(), text.slice(i + 1, -1).trim()] : [text, ''];
    }
  }
  return [text, ''];
}

function toRecord(day, head, registrant, body) {
  const status = head.match(STATUS)?.[1] ?? '';
  const rest = head.replace(CATEGORY, '').replace(STATUS, '').trim();
  const time = rest.match(/^\d{1,2}:\d\d(?:\s*[~-]\s*(?:\d{1,2}:\d\d)?)?/)?.[0] ?? '';
  const [content, place] = splitPlace(rest.slice(time.length).trim());
  const staff = [];
  const kept = body.filter((line) => {
    const m = line.match(/^-\s*담당과\s*:\s*(.*?)\s*-\s*안내자\s*:\s*(.*)$/);
    if (m) staff.push(...m.slice(1).filter(Boolean));
    return !m;
  });
  return {
    day, date: `${day} ${time}`.trim(), place, content, status,
    note: kept.join('\n').replace(/\n{3,}/g, '\n\n').trim(),
    person: staff.join(', ') || (registrant ? `${registrant} (등록)` : ''),
  };
}

// 일정검색 결과: 날짜 줄, '[분류] 시간 제목 (장소) [상태]' 줄, 등록자, 상세 내용
export function parseResults(html) {
  const lines = linesOf(html);
  const out = [];
  let day = '';
  let item = null;
  const flush = () => { if (item) out.push(toRecord(day, item.head, item.registrant, item.body)); item = null; };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^(19|20)\d\d-\d\d-\d\d$/.test(line)) {
      flush();
      day = line;
    } else if (day && CATEGORY.test(line)) {
      flush();
      let head = line;
      // 제목과 상태가 다른 칸에 있으면 잇는다.
      if (!STATUS.test(head)) {
        const more = lines.slice(i + 1, i + 5);
        const end = more.findIndex((l) => STATUS.test(l));
        if (end >= 0 && !more.slice(0, end + 1).some((l) => CATEGORY.test(l) || REGISTRANT.test(l))) {
          head = [head, ...more.slice(0, end + 1)].filter(Boolean).join(' ');
          i += end + 1;
        }
      }
      const inline = head.match(REGISTRANT);
      item = { head: head.replace(REGISTRANT, '').trim(), registrant: inline?.[1] ?? '', body: [] };
    } else if (item) {
      const who = !item.registrant && !item.body.some(Boolean) && line.match(/^등록자\s*:\s*(.*)$/);
      if (who) item.registrant = who[1];
      else if (/^copyright/i.test(line)) flush();
      else item.body.push(line);
    }
  }
  flush();
  return out;
}

export const looksLikeResults = (html) => linesOf(html).some((l) => /^(19|20)\d\d-\d\d-\d\d$/.test(l));
