import test from "node:test";
import assert from "node:assert/strict";
import { pickNaverLink, resolveItems } from "../src/api.js";

const card = (home, nav, href, title) =>
  `<a href="${home}">언론사</a>` + (nav ? `<a href="https://n.news.naver.com/mnews/article/${nav}?sid=100">네이버뉴스</a>` : "") +
  `<a href="https://keep.naver.com">Keep에 바로가기</a><a href="${href}"><span>${title}</span></a>`;
const T = "국회 탄핵소추단 집중심리 요청 방침";
const yna = card("https://www.yna.co.kr", "001/0016520182", "https://www.yna.co.kr/view/AKR1", T);
const newsis = card("https://www.newsis.com", "003/0014405560", "https://www.newsis.com/view/N1", T);
const local = card("http://www.local.kr", null, "http://www.local.kr/news?idxno=1", T);

test("원문 주소가 같은 기사의 네이버 링크를 고른다", () => {
  assert.equal(pickNaverLink(newsis + yna, T, "연합뉴스", "http://yna.co.kr/view/AKR1?utm_source=g"),
    "https://n.news.naver.com/mnews/article/001/0016520182");
});
test("제목이 같아도 다른 언론사 링크는 쓰지 않는다", () => {
  assert.equal(pickNaverLink(newsis, T, "동아일보", "https://www.donga.com/news/1"), null);
  assert.equal(pickNaverLink(newsis, T, "동아일보"), null);
});
test("앞 기사의 네이버 링크를 다음 기사에 붙이지 않는다", () => {
  assert.equal(pickNaverLink(yna + local, T, "지역신문", "http://www.local.kr/news?idxno=1"), null);
});
test("관련뉴스 묶음에서는 제목 뒤의 네이버 링크가 그 기사 것이다", () => {
  const item = (href, title, nav) => `<a href="${href}">${title}</a>` + (nav ? `<a href="https://n.news.naver.com/mnews/article/${nav}">네이버뉴스</a>` : "");
  const html = yna + item("https://news.sbs.co.kr/1", "다른 제목의 기사입니다", "055/0001413128") +
    item("https://www.whoplus.kr/1", T, null) + `<a href="https://media.naver.com/press/448">TV조선</a>` +
    item("https://imnews.imbc.com/2", T, "214/0001544425");
  assert.equal(pickNaverLink(html, T, "후플러스", "https://www.whoplus.kr/1"), null);
  assert.equal(pickNaverLink(html, T, "MBC 뉴스", "https://imnews.imbc.com/2"), "https://n.news.naver.com/mnews/article/214/0001544425");
});
test("구글이 막혀도 제목과 언론사로 네이버 링크를 찾는다", () => {
  assert.equal(pickNaverLink(newsis + yna, T, "연합뉴스"), "https://n.news.naver.com/mnews/article/001/0016520182");
});

test("10건을 바꿀 때 외부 호출은 21번, 네이버가 막혀도 원문 링크가 나온다", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (u, o) => {
    calls++;
    u = String(u);
    if (u.includes("search.naver.com")) return new Response("", { status: 403 });
    if (u.includes("batchexecute")) {
      const req = JSON.parse(new URLSearchParams(o.body).get("f.req"))[0];
      const rows = req.map((r) => ["wrb.fr", "Fbv4je", JSON.stringify(["garturlres", "https://press.kr/" + r[3], 1]), null, null, null, r[3]]);
      return new Response(")]}'\n\n" + JSON.stringify(rows.reverse()));
    }
    return new Response('<div data-n-a-sg="S" data-n-a-ts="1"></div>');
  });
  const list = Array.from({ length: 10 }, (_, i) => ({ url: `https://news.google.com/rss/articles/CBMiAU_yqL${i}?oc=5`, title: T, press: "x" }));
  const r = await resolveItems(list);
  assert.equal(calls, 21);
  assert.deepEqual(r.map((x) => x.real), list.map((_, i) => `https://press.kr/${i + 1}`));
});
