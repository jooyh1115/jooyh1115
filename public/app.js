import { markBora, mbcBora, buildTimeline, daysFor, nowNext, parsers } from '/schedule.js';

const $ = (id) => document.getElementById(id);
const PLAY = 'M8 5l11 7-11 7z';
const STOP = 'M7 7h10v10H7z';
const TV = 'M3 6h12v12H3zM15 10.5l6-3.5v10l-6-3.5z';
const GROW = 'M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7';
const STAR = 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z';

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k in el && k !== 'list') el[k] = v; else el.setAttribute(k, v);
  }
  el.append(...kids.filter((k) => k != null));
  return el;
}
function icon(d) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.append(document.createElementNS(ns, 'path'));
  svg.firstChild.setAttribute('d', d);
  return svg;
}
async function api(path) {
  const res = await fetch(path);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}
const store = {
  get(k, fallback) { try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 저장이 막힌 브라우저 */ } },
};

const { streams, stations, visualCount } = await api('/api/channels');
let favorites = new Set(store.get('favorites', []));
let health = {};
let live = null;

/* ---------- 오디오 ---------- */
const audio = $('player');
let current = null; // 고른 채널
let hls = null;
let attempt = 0; // 재생 시도 번호: 늦게 도착한 이전 채널의 응답을 버린다
let retried = false;

// 안드로이드 앱에서는 재생 상태를 알려 화면이 꺼져도 방송이 이어지게 한다.
function tellApp() {
  if (!window.RadioApp) return;
  const video = sounding && cards.get(sounding)?.dataset.name;
  RadioApp.nowPlaying($('toggle').dataset.on ? current.name : video || '');
  RadioApp.watching(players.size > 0);
}
window.radioStop = () => { soundOff(); stop(); [...players.keys()].forEach(closeVideo); };

function setState(text, link) {
  $('state').replaceChildren(text, ...(link ? [' ', h('a', { href: link, target: '_blank', rel: 'noopener' }, '공식 온에어 열기')] : []));
}
function setPlaying(on) {
  $('toggle').dataset.on = on ? '1' : '';
  paintToggle();
  tellApp();
}
function paintToggle() {
  const on = Boolean($('toggle').dataset.on || tuned);
  $('toggle').firstElementChild.firstElementChild.setAttribute('d', on ? STOP : PLAY);
  $('toggle').setAttribute('aria-label', on ? '정지' : '재생');
}
function release() {
  attempt++;
  hls?.destroy();
  hls = null;
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
}
function stop() {
  release();
  setPlaying(false);
  if (current) setState('정지됨');
}
function fail(message) {
  const st = current;
  if (!retried) { // 발급 주소가 만료됐을 수 있어 새 주소로 한 번 다시 시도
    retried = true;
    return start(st);
  }
  release();
  setPlaying(false);
  setState(message, st.home);
}
async function start(st) {
  release();
  const mine = attempt;
  setPlaying(true);
  setState('연결 중');
  try {
    const { src, hls: isHls } = await api(`/api/play/${st.id}`);
    if (mine !== attempt) return;
    if (isHls && window.Hls?.isSupported()) {
      hls = new Hls({ liveSyncDurationCount: 3 });
      hls.on(Hls.Events.ERROR, (_, e) => { if (e.fatal && mine === attempt) fail('지금은 재생할 수 없습니다.'); });
      hls.loadSource(src);
      hls.attachMedia(audio);
    } else {
      audio.src = src;
    }
    await audio.play();
  } catch (e) {
    if (mine !== attempt || e.name === 'AbortError') return;
    if (e.name === 'NotAllowedError') { release(); setPlaying(false); return setState('재생 버튼을 눌러 주세요'); }
    fail(e.name === 'NotSupportedError' ? '지금은 재생할 수 없습니다.' : e.message);
  }
}
function tune(st) {
  if (tuned) closeVideo(tuned);
  current = st;
  store.set('last', st.id);
  $('toggle').disabled = false;
  $('name').textContent = `${st.name}  ${st.freq}`;
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: st.name, artist: st.desc });
  mark();
}
function play(st) {
  tune(st);
  retried = false;
  soundOff();
  start(st);
}
// 목록과 다이얼: 보이는 라디오가 나가는 채널은 영상으로, 나머지는 소리로 튼다.
function choose(st) {
  const id = videoOf(st);
  if (!id) return play(st);
  if (id === tuned) return showCard(id);
  tune(st);
  const card = cards.get(id);
  if (!players.has(id)) $('wall').prepend(card);
  tuned = id;
  if (players.has(id)) soundOn(id); else openVideo(id, false);
  setState('보이는 라디오');
  paintToggle();
  renderLive();
  showCard(id);
}
function showCard(id) {
  cards.get(id).scrollIntoView({ block: 'nearest', inline: 'start', behavior: 'smooth' });
  if (matchMedia('(max-width:640px),(max-height:500px)').matches) $('visual').scrollIntoView({ behavior: 'smooth' });
}
audio.addEventListener('playing', () => { retried = false; setState(playingText()); });
audio.addEventListener('waiting', () => { if ($('toggle').dataset.on) setState('버퍼링 중'); });
audio.addEventListener('error', () => { if (!hls && audio.getAttribute('src')) fail('지금은 재생할 수 없습니다.'); });
const toggle = () => {
  if (tuned) closeVideo(tuned);
  else if (current) $('toggle').dataset.on ? stop() : choose(current);
};
$('toggle').onclick = toggle;
if ('mediaSession' in navigator) {
  navigator.mediaSession.setActionHandler('play', toggle);
  navigator.mediaSession.setActionHandler('pause', toggle);
}
$('vol').value = audio.volume = store.get('volume', 0.8);
let asking = false; // 취침 확인 중에는 소리를 절반으로 줄여 알아채게 한다
function applyVolume() {
  audio.volume = $('vol').value * (asking ? 0.5 : 1);
  for (const p of players.values()) p.volume(audio.volume);
}
$('vol').oninput = () => {
  store.set('volume', Number($('vol').value));
  applyVolume();
};

/* ---------- 보이는 라디오 ---------- */
const players = new Map(); // 재생 중인 영상 ID → { el, mute, unmute, volume, close }
const cards = new Map(); // 영상 ID → 카드. 새로고침해도 재생 중인 화면을 유지한다
let sounding = null;
let tuned = null; // 채널 버튼으로 연 영상. 다른 채널을 고르면 닫힌다

const failedVideos = new Map(); // 막혔거나 화면이 꺼져 있던 영상 ID → 다시 시도할 시각
const failed = (id) => failedVideos.get(id) > Date.now();
// 편성표에 보이는 라디오로 나온 시간인지. 편성표가 없으면 undefined.
function boraNow(id) {
  if (!timelines.get(id)?.some((p) => p.bora !== undefined)) return undefined;
  return Boolean(progNow(id)?.now.bora);
}
const showing = (c) => (c.videos.some((v) => v.hls) && boraNow(c.station) === false ? [] : c.videos.filter((v) => !(v.hls && failed(v.id))));
function videoOf(st) {
  const off = boraNow(st.id) === false;
  return live?.filter((c) => c.station === st.id && !(off && c.always)).flatMap(showing).find((v) => v.embed !== false && !failed(v.id))?.id;
}
// 영상을 볼 수 없으면 다시 고르지 않게 하고, 채널로 틀었다면 소리로 이어 듣는다.
function videoFailed(id, message, retry) {
  failedVideos.set(id, Date.now() + retry);
  const wasTuned = id === tuned;
  if (players.has(id)) closeVideo(id);
  if (wasTuned) play(current);
  renderLive();
  renderTiles();
  const p = cards.get(id)?.querySelector('.meta p');
  if (p) p.textContent = message;
}

function command(frame, func, args = []) {
  frame.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), 'https://www.youtube.com');
}
function youtubePlayer(id, name, muted) {
  const q = new URLSearchParams({ autoplay: 1, mute: muted ? 1 : 0, playsinline: 1, enablejsapi: 1, origin: location.origin });
  const el = h('iframe', {
    src: `https://www.youtube.com/embed/${id}?${q}`, title: name,
    allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen', referrerPolicy: 'strict-origin-when-cross-origin',
    onload: () => { // 재생이 막히면 알려 달라고 플레이어에 요청한다
      el.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), 'https://www.youtube.com');
      command(el, 'addEventListener', ['onError']);
    },
  });
  const onMessage = (e) => {
    if (e.source !== el.contentWindow || e.origin !== 'https://www.youtube.com') return;
    let data;
    try { data = JSON.parse(e.data); } catch { return; }
    if (data.event === 'onError') videoFailed(id, '유튜브에서만 볼 수 있는 영상입니다.', 6 * 3_600_000);
  };
  addEventListener('message', onMessage);
  return {
    el, mute: () => command(el, 'mute'), unmute: () => command(el, 'unMute'),
    volume: (v) => command(el, 'setVolume', [v * 100]), close() { removeEventListener('message', onMessage); },
  };
}
// 불 꺼진 스튜디오처럼 화면 전체가 까만지 본다.
function isDark(video) {
  if (video.readyState < 2 || video.paused) return false;
  const c = Object.assign(document.createElement('canvas'), { width: 32, height: 18 });
  const g = c.getContext('2d');
  g.drawImage(video, 0, 0, 32, 18);
  const { data } = g.getImageData(0, 0, 32, 18);
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += data[i] + data[i + 1] + data[i + 2];
  return sum / (32 * 18 * 3) < 16;
}
function hlsPlayer(id, name, muted) {
  const el = h('video', { controls: true, playsInline: true, muted, title: name });
  let engine = null;
  let closed = false;
  let dark = 0;
  const watch = setInterval(() => {
    dark = isDark(el) ? dark + 1 : 0;
    if (dark >= 3) videoFailed(id, '지금은 스튜디오 화면이 꺼져 있습니다.', 10 * 60_000);
  }, 2_000);
  const broken = () => {
    if (closed) return;
    videoFailed(id, '지금은 재생할 수 없습니다.', 3 * 60_000);
  };
  api(`/api/play/${id}`).then(({ src }) => {
    if (closed) return;
    if (window.Hls?.isSupported()) {
      engine = new Hls({ liveSyncDurationCount: 3, capLevelToPlayerSize: true });
      engine.on(Hls.Events.ERROR, (_, e) => { if (e.fatal) broken(); });
      engine.loadSource(src);
      engine.attachMedia(el);
    } else {
      el.onerror = broken;
      el.src = src;
    }
    el.play().catch(() => { /* 자동 재생이 막히면 영상의 재생 버튼을 쓴다 */ });
  }).catch(broken);
  return {
    el, mute: () => { el.muted = true; }, unmute: () => { el.muted = false; }, volume: (v) => { el.volume = v; },
    close() { closed = true; clearInterval(watch); engine?.destroy(); el.removeAttribute('src'); el.load(); },
  };
}
// 앱에서도 뒤로 가기로 작아진다. 전체 화면을 못 쓰는 곳에서는 창을 가득 채운다.
const isMax = (card) => document.fullscreenElement === card || card.classList.contains('max');
function paintMax() {
  for (const card of cards.values()) {
    const b = card.querySelector('.maxi');
    if (b) b.textContent = isMax(card) ? '작게' : '최대화';
  }
}
function maximize(card, on) {
  if (on === isMax(card)) return;
  if (!on) {
    card.classList.remove('max');
    if (document.fullscreenElement) document.exitFullscreen();
    return paintMax();
  }
  (card.requestFullscreen?.() ?? Promise.reject()).catch(() => { card.classList.add('max'); paintMax(); });
}
document.addEventListener('fullscreenchange', paintMax);
function paintSound() {
  for (const [id, card] of cards) {
    card.classList.toggle('sound', id === sounding);
    const b = card.querySelector('.snd');
    if (b) b.textContent = id === sounding ? '소리 끄기' : '소리 켜기';
  }
  tellApp();
}
function soundOff() {
  if (sounding && players.has(sounding)) players.get(sounding).mute();
  sounding = null;
  paintSound();
}
function soundOn(id) {
  soundOff();
  if ($('toggle').dataset.on) stop(); // 소리는 항상 한 곳에서만 난다
  sounding = id;
  players.get(id).unmute();
  players.get(id).volume(audio.volume);
  paintSound();
}
function openVideo(id, muted) {
  if (players.has(id)) return;
  const card = cards.get(id);
  const station = streams.find((s) => s.id === card.dataset.station);
  const player = (card.dataset.hls ? hlsPlayer : youtubePlayer)(id, card.dataset.name, muted);
  players.set(id, player);
  card.querySelector('.screen').replaceChildren(player.el);
  card.classList.add('live');
  card.querySelector('.meta').append(
    h('button', { className: 'maxi', onclick: () => maximize(card, !isMax(card)) }, '최대화'),
    h('button', { className: 'snd', onclick: () => (sounding === id ? soundOff() : soundOn(id)) }, '소리 켜기'),
    station ? h('button', { onclick: () => { if (players.has(id)) closeVideo(id); play(station); } }, '소리만') : '',
    h('button', { onclick: () => closeVideo(id) }, '닫기'),
  );
  if (!muted) soundOn(id);
  paintAll();
}
function closeVideo(id) {
  if (sounding === id) soundOff();
  if (tuned === id) {
    tuned = null;
    setState('정지됨');
    paintToggle();
  }
  players.get(id).close();
  players.delete(id);
  const card = cards.get(id);
  maximize(card, false);
  card.classList.remove('live');
  card.querySelector('.screen').replaceChildren(...poster(id, card.dataset.name, card.dataset.hls));
  card.querySelectorAll('.meta button').forEach((b) => b.remove());
  paintAll();
}
function poster(id, name, isHls) {
  const dot = h('span', { className: 'play' }, icon(PLAY));
  if (cards.get(id)?.dataset.embed === 'no' || (!isHls && failed(id))) {
    return [h('a', { className: 'open', href: `https://www.youtube.com/watch?v=${id}`, target: '_blank', rel: 'noopener', ariaLabel: `${name} 유튜브에서 보기` },
      h('b', {}, name), h('span', { className: 'ext' }, '유튜브에서 보기'))];
  }
  const grow = h('button', { className: 'grow', ariaLabel: `${name} 최대화`, onclick: () => { maximize(cards.get(id), true); openVideo(id, false); } }, icon(GROW));
  return [h('button', { className: 'open', ariaLabel: `${name} 보기`, onclick: () => openVideo(id, false) },
    h('b', {}, name),
    isHls ? null : h('img', { src: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, alt: '', loading: 'lazy', onerror: (e) => e.target.remove() }), dot), grow];
}
const shownCards = () => [...cards].filter(([, c]) => !c.hidden && (c.classList.contains('live') || !c.querySelector('a.open')));
function paintAll() {
  tellApp();
  const shown = shownCards();
  $('all').hidden = !shown.length;
  $('all').textContent = shown.every(([id]) => players.has(id)) ? '모두 닫기' : '모두 함께 보기';
}
$('all').onclick = () => {
  const ids = shownCards().map(([id]) => id);
  if (ids.every((id) => players.has(id))) ids.forEach(closeVideo);
  else ids.forEach((id) => openVideo(id, true));
};

function renderLive() {
  if (!live) return;
  const now = new Map(live.flatMap((c) => showing(c).map((v) => [v.id, { ...v, name: c.name, group: c.group, station: c.station }])));
  for (const [id, card] of cards) {
    if (!now.has(id) && !players.has(id)) { card.remove(); cards.delete(id); }
  }
  for (const [id, v] of now) {
    if (cards.has(id)) continue;
    const card = h('article', { className: 'card' }, h('div', { className: 'screen' }),
      h('div', { className: 'meta' }, h('div', {}, h('strong', {}, v.name), h('p', { title: v.title }, v.title))));
    card.dataset.name = v.name;
    if (v.embed === false) card.dataset.embed = 'no';
    if (v.hls) card.dataset.hls = '1';
    if (v.station) card.dataset.station = v.station;
    card.dataset.find = `${v.name} ${v.group} ${v.title}`.toLowerCase();
    cards.set(id, card);
    card.firstChild.append(...poster(id, v.name, v.hls));
    $('wall').append(card);
  }
  const q = query();
  for (const [id, card] of cards) card.hidden = !players.has(id) && !matches(card.dataset.find, q);

  $('wall').querySelector('.empty')?.remove();
  const errors = live.filter((c) => c.error);
  if (![...cards.values()].some((c) => !c.hidden)) {
    $('wall').append(h('p', { className: 'empty' }, q.length ? '검색한 이름의 생방송이 없습니다.'
      : errors.length === live.length ? '유튜브에 연결하지 못했습니다. 잠시 후 자동으로 다시 확인합니다.' : '지금 방송 중인 보이는 라디오가 없습니다. 3분마다 다시 확인합니다.'));
  }
  $('vstat').textContent = `${visualCount}개 채널 중 ${live.filter((c) => showing(c).length).length}개 생방송`
    + (errors.length ? `, ${errors.length}개 확인 실패` : '');
  const list = (title, items) => items.length ? [h('h3', {}, title), h('ul', {}, ...items.map((c) => h('li', {},
    c.channel ? h('a', { href: `https://www.youtube.com/channel/${c.channel}`, target: '_blank', rel: 'noopener' }, `${c.name} 유튜브`) : h('span', {}, c.name, nextBora(c.station)))))] : [];
  const idle = live.filter((c) => !showing(c).length && matches(`${c.name} ${c.group}`.toLowerCase(), q));
  $('off').replaceChildren(...list('지금은 쉬는 채널', idle.filter((c) => !c.error)), ...list('확인하지 못한 채널', idle.filter((c) => c.error)));
  paintAll();
}
let liveAt = 0;
async function refreshLive() {
  if (document.hidden) return; // 화면을 보지 않을 때는 데이터를 쓰지 않는다
  liveAt = Date.now();
  try { live = await api('/api/live'); renderLive(); renderTiles(); } catch { $('vstat').textContent = '생방송 정보를 불러오지 못했습니다'; }
}

/* ---------- 편성표 ---------- */
// 채널 ID → 프로그램 목록. 저장해 두고 다음에 켤 때 바로 보여준다. 끝나는 때를 모르면 저장할 때 null이 된다.
const timelines = new Map(store.get('schedule', []).map(([id, list]) => [id, list.map((p) => ({ ...p, end: p.end ?? Infinity }))]));
const progNow = (id) => nowNext(timelines.get(id) ?? [], Date.now());
const clock = (t) => new Date(t).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Seoul' });
function left(ms) {
  const m = Math.ceil(ms / 60_000);
  return m < 60 ? `${m}분 남음` : `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''} 남음`;
}
const playingText = () => `재생 중 · ${progNow(current.id)?.now.title ?? current.desc}`;

function program(id) {
  const p = progNow(id);
  if (!p) return [];
  const { now, next } = p;
  const known = Number.isFinite(now.end);
  return [h('span', { className: 'prog' }, h('b', {}, now.title),
    known ? h('time', {}, `${clock(now.end)}까지 · ${left(now.end - Date.now())}`) : null,
    known ? h('progress', { max: now.end - now.start, value: Date.now() - now.start, ariaHidden: 'true' }) : null,
    next ? h('span', { className: 'next' }, `다음 ${clock(next.start)} ${next.title}`) : null)];
}
function nextBora(id) {
  const p = timelines.get(id)?.find((x) => x.bora && (x.boraFrom ?? x.start) > Date.now());
  if (!p) return '';
  const from = p.boraFrom ?? p.start;
  const tomorrow = new Date(from + 9 * 3_600_000).getUTCDate() !== new Date(Date.now() + 9 * 3_600_000).getUTCDate();
  return ` · ${tomorrow ? '내일 ' : ''}${clock(from)} ${p.title}`;
}
let boraState = '';
function paintPrograms() {
  // 프로그램이 바뀌어 보이는 라디오가 시작되거나 끝나면 왼쪽 화면과 채널 표시도 바꾼다.
  const state = streams.map((s) => `${boraNow(s.id)}${videoOf(s) ?? ''}`).join();
  if (state !== boraState) {
    boraState = state;
    renderLive();
    renderTiles();
  }
  document.querySelectorAll('.tile').forEach((el) => {
    el.querySelector('.prog')?.remove();
    el.querySelector('small').after(...program(el.dataset.id));
  });
  if (current && $('state').textContent.startsWith('재생 중')) setState(playingText());
}
async function refreshSchedules() {
  const days = daysFor(Date.now());
  const texts = new Map(); // 여러 채널이 한 편성표를 함께 쓴다
  const load = (path) => {
    if (!texts.has(path)) texts.set(path, fetch(`/api/schedule/${path}`).then((r) => (r.ok ? r.text() : Promise.reject(new Error(r.status)))));
    return texts.get(path);
  };
  await Promise.all(streams.filter((s) => s.prog).map(async ({ id, prog: [source, parser, key], bora }) => {
    const got = await Promise.all(days.map(async (ymd) => {
      try { return { ymd, list: parsers[parser](await load(`${source}/${ymd}`), key, ymd) }; } catch { return { ymd, list: [] }; }
    }));
    let list = buildTimeline(got);
    if (!list.length) return; // 잠시 못 받으면 먼저 받은 편성표를 계속 쓴다
    if (bora) try { list = markBora(list, mbcBora(await load(`${bora[0]}/${days[0]}`), bora[1])); } catch { /* 표시 없이 쓴다 */ }
    timelines.set(id, list);
    paintPrograms();
  }));
  store.set('schedule', [...timelines]);
}

/* ---------- 채널 목록 ---------- */
// 이 서버에서 아직 재생이 확인되지 않은 주소(pending)는 연결될 때만 보여준다.
const usable = (s) => !s.pending || health[s.id];
const query = () => $('q').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
const matches = (text, q) => q.every((w) => text.includes(w));

function tile(s) {
  const on = favorites.has(s.id);
  const video = videoOf(s);
  const el = h('div', { className: video ? 'tile video' : 'tile' },
    h('button', { className: 'go', onclick: () => choose(s) }, h('strong', {}, s.name), h('small', {}, `${s.freq} · ${s.desc}`), ...program(s.id),
      video ? h('span', { className: 'tv' }, icon(TV), '보이는 라디오') : null),
    h('button', { className: 'fav', ariaLabel: `${s.name} 즐겨찾기`, ariaPressed: String(on), onclick: () => {
      on ? favorites.delete(s.id) : favorites.add(s.id);
      store.set('favorites', [...favorites]);
      renderTiles();
    } }, icon(STAR)));
  el.dataset.id = s.id;
  return el;
}
function renderTiles() {
  const q = query();
  const shown = streams.filter((s) => usable(s) && matches(`${s.name} ${s.group} ${s.freq} ${s.desc} ${progNow(s.id)?.now.title ?? ''}`.toLowerCase(), q));
  const groups = new Map();
  const add = (g, s) => groups.set(g, [...(groups.get(g) ?? []), s]);
  shown.filter((s) => favorites.has(s.id)).forEach((s) => add('즐겨찾기', s));
  shown.forEach((s) => add(s.group, s));
  $('tiles').replaceChildren(...(shown.length
    ? [...groups].flatMap(([g, list]) => [h('h3', {}, g), h('div', { className: 'grid' }, ...list.map(tile))])
    : [h('p', { className: 'empty' }, '바로 들을 수 있는 채널 중에는 없습니다.')]));
  mark();
}
function renderStations() {
  const q = query();
  const byNo = new Map(streams.filter((s) => s.no && usable(s)).map((s) => [s.no, s]));
  const shown = stations.filter((s) => matches(`${s.name} ${s.owner} ${s.region} ${s.freq} ${byNo.get(s.no)?.name ?? ''}`.toLowerCase(), q));
  const regions = Map.groupBy ? Map.groupBy(shown, (s) => s.region)
    : shown.reduce((m, s) => m.set(s.region, [...(m.get(s.region) ?? []), s]), new Map());
  $('sstat').textContent = q.length ? `${shown.length}곳 찾음` : `허가 방송국 ${stations.length}곳`;
  const opened = new Set([...document.querySelectorAll('#stations details[open]')].map((d) => d.dataset.region));
  $('stations').replaceChildren(...[...regions].map(([region, list]) => h('details', { open: q.length > 0 || (!filtered && opened.has(region)), 'data-region': region },
    h('summary', {}, region, h('span', {}, `${list.length}곳`)),
    h('ul', { className: 'rows' }, ...list.sort((a, b) => a.freq - b.freq).map((s) => {
      const st = byNo.get(s.no);
      return h('li', {}, h('b', {}, s.freq || '–', ' ', h('small', {}, s.band)),
        h('span', {}, st?.name ?? s.name, s.note ? h('em', {}, ` ${s.note}`) : null),
        st ? h('button', { onclick: () => play(st) }, '듣기') : h('a', { href: s.onair ?? s.home, target: '_blank', rel: 'noopener' }, s.onair ? 'KBS 온에어' : '홈페이지'));
    })))));
}

const at = (f) => `${((f - 87.5) / 21) * 100}%`;
const needle = h('div', { id: 'needle', hidden: true });
function renderDial() {
  const scale = h('div', { className: 'scale' });
  for (let f = 88; f <= 108; f += 2) { const i = h('i', {}, String(f)); i.style.left = at(f); scale.append(i); }
  const ends = [-1, -1, -1]; // 이름표가 겹치지 않게 빈 줄에 놓는다
  streams.filter((s) => !s.local && Number(s.freq)).sort((a, b) => a.freq - b.freq).forEach((s) => {
    const x = ((s.freq - 87.5) / 21) * 1180, half = s.name.length * 6 + 8;
    const free = ends.findIndex((e) => e < x - half);
    const row = free < 0 ? ends.indexOf(Math.min(...ends)) : free;
    ends[row] = x + half;
    const b = h('button', { onclick: () => choose(s), title: `${s.freq} MHz` }, s.name);
    b.dataset.id = s.id;
    b.style.left = at(s.freq);
    b.style.setProperty('--row', `${2 + row * 26}px`);
    scale.append(b);
  });
  scale.append(needle);
  $('dial').append(scale);
}
function mark() {
  document.querySelectorAll('.tile, .scale button').forEach((el) => {
    el.classList.toggle('on', el.dataset.id === current?.id);
    if (el.matches('.tile') && el.dataset.id in health) el.classList.add(health[el.dataset.id] ? 'up' : 'down');
  });
  needle.hidden = current?.local || !Number(current?.freq); // 다이얼은 수도권 주파수
  if (!needle.hidden) {
    needle.style.left = at(current.freq);
    $('dial').scrollTo({ left: needle.offsetLeft - $('dial').clientWidth / 2 });
  }
}
async function refreshHealth() {
  try {
    health = await api('/api/health');
    const listed = streams.filter(usable);
    const up = listed.filter((s) => health[s.id]).length;
    $('astat').textContent = `${listed.length}개 중 ${up}개 연결됨`;
    renderTiles();
    renderStations();
  } catch { $('astat').textContent = '연결 상태를 확인하지 못했습니다'; }
}

let filtered = false; // 직전에 검색 중이었으면 펼침 상태를 이어받지 않는다
$('q').oninput = () => {
  $('audio').scrollTop = 0;
  renderTiles();
  renderStations();
  renderLive();
  filtered = query().length > 0;
};
renderDial();
renderTiles();
renderStations();
const last = streams.find((s) => s.id === store.get('last'));
if (last) { // 자동 재생은 브라우저가 막으므로 마지막 채널만 맞춰 둔다
  current = last;
  $('toggle').disabled = false;
  $('name').textContent = `${last.name}  ${last.freq}`;
  setState('마지막으로 들은 채널');
  mark();
}
refreshLive();
refreshHealth();
refreshSchedules();
setInterval(paintPrograms, 30_000);
setInterval(refreshSchedules, 20 * 60_000);
setInterval(refreshLive, 3 * 60_000);
document.addEventListener('visibilitychange', () => { if (Date.now() - liveAt > 3 * 60_000) refreshLive(); });
setInterval(refreshHealth, 5 * 60_000);

/* ---------- 취침 확인 ---------- */
const MIN = 60_000;
const SLEEP = { until: 6, every: 30 * MIN, wait: 3 * MIN }; // 밤 12시부터 until시까지
let answered = Date.now(); // 마지막으로 화면을 만졌거나 답한 때
let askedAt = 0;

function closeAsk() {
  askedAt = 0;
  asking = false;
  answered = Date.now();
  if ($('sleep').open) $('sleep').close();
  applyVolume();
  window.RadioApp?.sleepAsk?.(false);
}
function sleepCheck() {
  const now = new Date();
  if (!$('toggle').dataset.on && !sounding) { // 듣지 않는 동안은 세지 않는다
    if (askedAt) closeAsk();
    answered = Date.now();
    return;
  }
  if (askedAt) {
    if (now - askedAt < SLEEP.wait) return;
    closeAsk();
    window.radioStop();
    setState('답이 없어 껐습니다. 안녕히 주무세요');
    return;
  }
  if ($('moon').ariaPressed !== 'true' || now.getHours() >= SLEEP.until) return;
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  if (now - Math.max(midnight, answered) < SLEEP.every) return;
  askedAt = Date.now();
  asking = true;
  applyVolume();
  $('sleep').showModal();
  window.RadioApp?.sleepAsk?.(true);
}
window.radioKeep = closeAsk;
$('keep').onclick = closeAsk;
$('off-now').onclick = () => { closeAsk(); window.radioStop(); };
$('sleep').addEventListener('cancel', closeAsk);
for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => { answered = Date.now(); });
$('moon').ariaPressed = String(store.get('sleep', true));
$('moon').onclick = () => {
  const on = $('moon').ariaPressed !== 'true';
  $('moon').ariaPressed = String(on);
  store.set('sleep', on);
  setState(on ? '취침 확인 켜짐: 밤 12시부터 30분마다 물어봅니다' : '취침 확인 꺼짐');
};
setInterval(sleepCheck, 10_000);

/* ---------- 업데이트 내용 ---------- */
const changes = await fetch('/changes.json').then((r) => r.json()).catch(() => []);
const bullets = (items) => h('ul', {}, ...items.map((t) => h('li', {}, t)));
$('changes').append(...changes.map((c) => h('details', {}, h('summary', {}, c.version), bullets(c.items))));
// 바뀐 내용은 눌러야 펼쳐진다.
function notice(message, items, ...buttons) {
  const list = items.length ? bullets(items) : '';
  if (list) list.hidden = true;
  $('update').hidden = false;
  $('update').replaceChildren(h('span', {}, message), h('div', {},
    list && h('button', { className: 'quiet', ariaExpanded: 'false', onclick: (e) => {
      list.hidden = !list.hidden;
      e.target.ariaExpanded = String(!list.hidden);
    } }, '업데이트 내용'), ...buttons), list);
}

/* ---------- 앱 업데이트 (안드로이드) ---------- */
if (window.RadioApp?.checkUpdate) {
  window.appUpdate = (state, version, notes, why, url) => {
    if (state === 'latest' || state === 'offline') {
      $('version').textContent = `앱 버전 ${version} · ${state === 'latest' ? '최신 버전입니다' : '새 버전을 확인하지 못했습니다'}`;
      return;
    }
    $('version').textContent = `앱 버전 ${RadioApp.version()} · 새 버전 있음: ${version}`;
    const text = {
      ready: ['새 버전이 준비됐습니다', '업데이트'],
      permission: ['업데이트하려면 이 앱의 설치 권한을 한 번 켜 주세요', '권한 켜기'],
      installing: ['업데이트 중입니다. 앱이 닫히면 알림을 눌러 다시 열어 주세요'],
      failed: [`업데이트하지 못했습니다${why ? `: ${why}` : ''}`, '다시 시도'],
    }[state];
    notice(`${text[0]} (${version})`, notes ? notes.split('\n') : [], 
      state === 'failed' && url ? h('a', { href: url }, '직접 받기') : '',
      text[1] ? h('button', { onclick: () => RadioApp.installUpdate() }, text[1]) : '');
  };
  $('version').textContent = `앱 버전 ${RadioApp.version()}`;
  const version = RadioApp.version();
  if (store.get('version') !== version && store.get('last')) { // 처음 설치한 경우에는 알리지 않는다
    notice(`새 버전 ${version}으로 업데이트됐습니다`, changes[0]?.items ?? [], h('button', { onclick: () => { $('update').hidden = true; } }, '확인'));
  }
  store.set('version', version);
  $('recheck').hidden = false;
  $('recheck').onclick = () => { $('version').textContent = '새 버전 확인 중'; RadioApp.checkUpdate(); };
  RadioApp.checkUpdate();
  setInterval(() => RadioApp.checkUpdate(), 6 * 60 * 60_000);
}
