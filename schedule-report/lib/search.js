import { FIELDS } from './extract.js';

const norm = (s) => s.normalize('NFC').toLowerCase().replace(/\s+/g, '');

// 띄어쓰기와 대소문자는 무시한다. '시민 회관'으로도 '시민회관'을 찾는다.
export function search(records, keywords, mode = 'or') {
  const keys = keywords.map(norm).filter(Boolean);
  if (!keys.length) return [];
  return records.filter((r) => {
    const fields = FIELDS.map((f) => norm(r[f] ?? ''));
    const has = (k) => fields.some((f) => f.includes(k));
    return mode === 'and' ? keys.every(has) : keys.some(has);
  });
}
