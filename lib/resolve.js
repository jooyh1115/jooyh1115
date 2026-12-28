import { getText } from './http.js';

// 방송 3사는 재생할 때마다 만료 시간이 있는 주소를 발급하므로 고정 주소를 쓸 수 없다.
const ENDPOINTS = {
  kbs: (key) => `https://cfpwwwapi.kbs.co.kr/api/v1/landing/live/channel_code/${key}`,
  mbc: (key) => `https://sminiplay.imbc.com/aacplay.ashx?agent=webapp&channel=${key}`,
  kbsbora: (key) => ENDPOINTS.kbs(key),
  sbsbora: (key) => `https://apis.sbs.co.kr/play-api/1.0/onair/channel/${key}?platform=pcweb&protocol=hls&ssl=Y`,
  sbs: (key) => `https://apis.sbs.co.kr/play-api/1.0/livestream/${key}?protocol=hls&ssl=Y`,
};

export function parseKbs(text) {
  const items = JSON.parse(text).channel_item ?? [];
  const item = items.find((i) => i.media_type === 'radio' && i.service_url) ?? items.find((i) => i.service_url);
  return item?.service_url;
}

// '보라' = 보이는 라디오 영상
export function parseKbsBora(text) {
  return JSON.parse(text).channel_item?.find((i) => i.media_type === 'bora')?.service_url;
}

// 보이는 라디오를 하지 않는 시간에는 onair_yn이 N이고 주소가 비어 있다.
export function parseSbsBora(text) {
  const { info, source } = JSON.parse(text).onair ?? {};
  if (info?.onair_yn !== 'Y') return undefined;
  return [source?.mediasource, ...(source?.mediasourcelist ?? [])].find((m) => m?.mediaurl)?.mediaurl;
}

// MBC·SBS는 주소만 적힌 텍스트 또는 주소가 든 JSON(P)을 돌려준다.
export function parseFirstUrl(text) {
  return text.replaceAll('\\/', '/').match(/https?:\/\/[^\s"'<>\\]+/)?.[0];
}

// MBC는 편성표에서 지금 하는 보이는 라디오를 찾은 뒤 그 방송의 주소를 받는다.
export function parseMbcBora(text, channel, t) {
  const now = new Date(t + 9 * 3_600_000).toISOString();
  const hhmm = now.slice(11, 13) + now.slice(14, 16);
  return JSON.parse(text).find((p) => p.Channel === channel && p.BroadDate === now.slice(0, 10) && p.StartTime <= hhmm && hhmm < p.EndTime);
}
async function findMbcBora(key) {
  const p = parseMbcBora(await getText('https://miniapi.imbc.com/bora/scheduleList'), { sfm: 'STFM', mfm: 'FM4U' }[key], Date.now());
  if (!p) return undefined;
  return parseFirstUrl(await getText(`https://nminiplay.imbc.com/channelboraplay.ashx?agent=webapp&channel=${key}&bid=${p.BroadCastID}&startTime=${p.StartTime}`));
}

const PARSERS = { kbs: parseKbs, kbsbora: parseKbsBora, sbsbora: parseSbsBora, mbc: parseFirstUrl, sbs: parseFirstUrl };

export async function findStream(station) {
  if (station.url) return station.url;
  if (station.resolver === 'mbcbora') return findMbcBora(station.key);
  const endpoint = ENDPOINTS[station.resolver];
  if (!endpoint) throw new Error(`알 수 없는 resolver: ${station.resolver}`);
  const text = await getText(endpoint(station.key));
  return PARSERS[station.resolver](text);
}

export async function resolveStream(station) {
  const url = await findStream(station);
  if (!url) throw new Error('응답에 재생 주소가 없습니다');
  return url;
}
