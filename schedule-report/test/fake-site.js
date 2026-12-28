import { createServer } from 'node:http';

const PRESS = { 3: ' 꾸미 오찬: 조선 홍길동, 중앙 김철수', 4: ' 홍길동 기자 차담', 5: ' 한겨레 이영희·홍길동 기자', 6: ' 기자간담회' };
export const visited = [];
// 로그인, 달력, 상세 화면이 있는 모의 사이트
export const fake = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  visited.push(url.pathname);
  let body = '';
  for await (const c of req) body += c;
  const authed = req.headers.cookie?.includes('sid=ok');
  const page = (html) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(html); };
  if (url.pathname === '/m/login_ok.php') {
    if (body === 'token=t1&uid=%ED%99%8D%EA%B8%B8%EB%8F%99&upw=p%26w') res.setHeader('set-cookie', 'sid=ok; path=/');
    else return page('<script>alert("비밀번호가 틀립니다"); history.back();</script>');
    return page('<script>location.href="/m/";</script>');
  }
  if (!authed) return page('<form method="post" action="login_ok.php"><input type="hidden" name="token" value="t1"><input name="uid"><input type="password" name="upw"></form>');
  if (url.pathname === '/m/schedule.php') {
    const m = Number(url.searchParams.get('month') ?? 5);
    return page(`<a href="?year=2026&amp;month=${m - 1}">이전</a><a href="schedule_view.php?no=${m}">회의${m}</a><a href="schedule_delete.php?no=${m}">삭제</a>`);
  }
  if (url.pathname === '/m/schedule_view.php') {
    const n = url.searchParams.get('no');
    return page(`<table><tr><th>일시</th><td>2026-${n}-10 14:00</td></tr><tr><th>장소</th><td>${n % 2 ? '구청' : '시민회관'}</td></tr><tr><th>내용</th><td>회의${n}${PRESS[n] ?? ''}</td></tr><tr><th>비고</th><td></td></tr><tr><th>담당자</th><td>담당 A</td></tr></table>`);
  }
  page('<a href="schedule.php">일정</a><a href="logout.php">로그아웃</a>');
});
