// 사이트의 진짜 로그인 화면 안에서 실행된다(MainActivity.SiteLogin).
// 돌려주는 값: 'in' 로그인됨, 'form' 로그인 화면, 'wait' 넘어가는 중
(function (id, password, fill) {
  var docs = [];
  (function add(w) {
    try { if (w.document && w.document.documentElement) docs.push(w.document); } catch (e) { return; }
    for (var i = 0; i < w.frames.length; i++) add(w.frames[i]);
  })(window);
  for (var d = 0; d < docs.length; d++) {
    var pw = docs[d].querySelector('input[type=password]');
    if (!pw) continue;
    if (!fill) return 'form';
    var inputs = [].slice.call(docs[d].querySelectorAll('input'));
    var name = inputs.slice(0, inputs.indexOf(pw)).reverse().filter(function (i) { return i.type === 'text' || i.type === 'email'; })[0];
    if (!name) return 'form';
    [[name, id], [pw, password]].forEach(function (p) {
      p[0].focus();
      p[0].value = p[1];
      ['input', 'change'].forEach(function (t) { p[0].dispatchEvent(new Event(t, { bubbles: true })); });
    });
    // 표와 폼이 어긋난 옛 HTML에서는 버튼이 폼 바깥에 있는 것처럼 보여, 위치 대신 소속(form)으로 찾는다.
    var button = [].slice.call(docs[d].querySelectorAll('input[type=image], input[type=submit], button')).filter(function (n) { return n.form === pw.form; })[0]
      || [].slice.call(docs[d].querySelectorAll('a, img, input[type=button]')).filter(function (n) {
        return /login|로그인/i.test([n.alt, n.src, n.value, n.textContent, n.getAttribute('onclick'), n.getAttribute('href')].join(' '));
      })[0];
    if (button) button.click(); else if (pw.form) pw.form.submit();
    return 'form';
  }
  var inside = docs.some(function (doc) { return doc.querySelector('a, area, [onclick]') && /로그아웃|logout/i.test(doc.documentElement.innerHTML); });
  return inside ? 'in' : 'wait';
})
