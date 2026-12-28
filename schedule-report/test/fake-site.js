import { createServer } from 'node:http';
import { encodeForm } from '../lib/client.js';

// 실제 사이트의 화면 흐름을 본뜬 EUC-KR 모의 사이트. 이름은 모두 지어낸 것이다.
export const visited = [];
const euc = (text) => Buffer.from(encodeForm([[text, '']], 'euc-kr').slice(0, -1).replace(/\+/g, ' ')
  .replace(/%([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))), 'latin1');

const EVENTS = [
  ['2025-06-20', '08:10~08:40 불교방송 아침뉴스(생방) (방송센터(본관) 3층)', '확정', '지난번 뵈었던 홍길동 기자님과 논의하신<br />\n불교방송(BBS) 출연 일정은<br />\n<아침 뉴스(08:00~09:00)><br />\n- 앵커: BBS 홍길동 기자(010-0000-0000)<br />\n- 담당: 유가람PD(010-0000-0000)'],
  ['2025-06-12', '12:00 꾸미오찬 (나무식당)', '확정', '기자 6명<br />\n- 서울경제 박가을<br />\n- 한국일보 김철수<br />\n- 뉴스1 이영희<br />\n- kbs 최하늘<br />\n- 경향 심바다<br />\n<br />\n*선가람 보좌관 배석<br />\n- 예약자명: 송나래'],
  ['2025-06-11', '10:00 정책 발표 기자회견 (시청 기자회견실)', '참고', '주최: 시민 모임'],
  ['2025-06-11', '15:40 연뉴tv 여름 인터뷰 (회의실)', '확정', '- 담당과 : 오하나 선임 &nbsp;&nbsp;&nbsp; - 안내자 : <br />\n지난 꾸미오찬때 뵌 연합뉴스tv 장별이 기자님으로부터 요청 들어왔습니다.'],
  ['2025-05-05', '18:00 꾸미만찬 (바다식당)', '미정', '한국일보 김철수, 서울경제 박가을 기자'],
  ['2025-04-01', '12:00 꾸미오찬 (식당)', '취소', '한국일보 김철수'],
  ['2025-03-09', '김철수 결혼식 (예식장)', '확정', ''],
];

const results = (word) => {
  let last = '';
  return EVENTS.filter((e) => e.join(' ').includes(word)).map(([day, title, status, body]) => {
    const head = day === last ? '' : `<tr><td colspan=2 bgcolor=#dddddd><b>${day}</b></td></tr>`;
    last = day;
    return `${head}<tr><td><b>[외부행사] ${title} [<font color=red>${status}</font>]</b></td><td align=right>등록자 : 다</td></tr><tr><td colspan=2><ul>${body}</ul></td></tr>`;
  }).join('\n');
};

export const fake = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  visited.push(url.pathname);
  let body = '';
  for await (const c of req) body += c;
  const page = (html, headers = {}) => { res.writeHead(200, { 'content-type': 'text/html; charset=euc-kr', ...headers }); res.end(euc(html)); };
  if (url.pathname === '/m/login_ok.php') {
    return /^user=%C8%AB%B1%E6%B5%BF&(pass=p%26w&(save=on&)?x=\d+&y=\d+|x=\d+&y=\d+&pass=p%26w(&save=on)?|pass=p%26w(&save=on)?&x=\d+&y=\d+)$/.test(body)
      ? page('<script>location.href="/m/";</script>', { 'set-cookie': 'PHPSESSID=ok; path=/' })
      : page('<script>alert("비밀번호가 틀립니다"); history.back();</script>');
  }
  if (!req.headers.cookie?.includes('PHPSESSID=ok')) return page('<table><form method="post" action="login_ok.php"><tr><td>Name<input name="user"></td><td><input type="image" src="login.gif"></td></tr><tr><td>Pass<input type="password" name="pass"><input type="checkbox" name="save" checked>Pass 저장</td></tr></form></table>');
  switch (url.pathname) {
    case '/m/': return page('<a href="logout.php">로그아웃</a><a href="plan.php"><img src="a.gif"><br>후보일정</a><a href="memo.php">단문게시판</a><a href="../pc.php">PC버전<br>(넓게)</a>');
    case '/m/plan.php': return page('<a href="logout.php">로그아웃</a><a href="plan.php?no=1&mode=del">삭제</a>');
    case '/pc.php': return page('<a href="logout.php"><img src="x.gif" alt="로그아웃"></a><a href="/plan/list.php">▶ 후보일정</a>');
    case '/plan/list.php': return page('<a href="/logout.php">로그아웃</a><a href="javascript:;" onclick="location.href=\'search.php\'"><img src="s.gif"> 일정검색</a><a href="write.php">일정등록</a>');
    case '/plan/search.php': {
      const raw = body.match(/key=([^&]*)/)?.[1];
      const word = raw && new TextDecoder('euc-kr').decode(Buffer.from(raw.replace(/%(..)/g, (_, h) => String.fromCharCode(parseInt(h, 16))), 'latin1'));
      return page(`<a href="/logout.php">로그아웃</a>일정검색<form method=post action="search.php">검색할 내용<input type=text name=key value="${word ?? ''}"><input type=submit value="검색"></form><a href="list.php">목록으로</a><table>${word ? results(word) : ''}</table>`);
    }
    default: res.writeHead(404).end();
  }
});
