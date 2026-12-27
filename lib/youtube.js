import { cached, getText } from './http.js';

const VIDEO_ID = /^[\w-]{11}$/;

// 채널 '실시간' 탭의 페이지 데이터에서 지금 방송 중인 항목만 골라낸다.
export function parseLive(html) {
  const m = html.match(/var ytInitialData = (\{.*?\});<\/script>/s);
  if (!m) throw new Error('유튜브 페이지 형식이 바뀌었습니다');
  const found = new Map();
  (function walk(node) {
    if (!node || typeof node !== 'object') return;
    const video = node.lockupViewModel ?? node.videoRenderer;
    if (video) {
      const id = video.contentId ?? video.videoId;
      const title = video.metadata?.lockupMetadataViewModel?.title?.content
        ?? video.title?.runs?.map((r) => r.text).join('') ?? '';
      if (VIDEO_ID.test(id ?? '') && /"(THUMBNAIL_OVERLAY_BADGE_STYLE_LIVE|BADGE_STYLE_TYPE_LIVE_NOW)"/.test(JSON.stringify(video))) {
        found.set(id, { id, title });
      }
      return;
    }
    Object.values(node).forEach(walk);
  })(JSON.parse(m[1]));
  return [...found.values()];
}

// 방송사가 다른 앱에서의 재생을 막아 둔 영상은 유튜브에서만 볼 수 있다.
export const parseEmbeddable = (html) => !/previewPlayabilityStatus\\*":\{\\*"status\\*":\\*"(UNPLAYABLE|ERROR)/.test(html);
const embeddable = cached(6 * 3_600_000, async (id) => parseEmbeddable(await getText(`https://www.youtube.com/embed/${id}`, { headers: { referer: 'http://127.0.0.1/' } })));

export async function fetchLive(channel) {
  const load = async () => parseLive(await getText(`https://www.youtube.com/channel/${channel}/streams`, {
    timeout: 20_000, headers: { 'accept-language': 'ko' },
  }));
  const videos = await load().catch(load); // 가끔 데이터가 빠진 페이지가 오므로 한 번 더 시도
  return Promise.all(videos.map(async (v) => ({ ...v, embed: await embeddable(v.id).catch(() => true) })));
}
