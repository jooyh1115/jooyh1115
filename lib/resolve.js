import { getText } from './http.js';

// 방송 3사는 재생할 때마다 만료 시간이 있는 주소를 발급하므로 고정 주소를 쓸 수 없다.
const ENDPOINTS = {
  kbs: (key) => `https://cfpwwwapi.kbs.co.kr/api/v1/landing/live/channel_code/${key}`,
  mbc: (key) => `https://sminiplay.imbc.com/aacplay.ashx?agent=webapp&channel=${key}`,
  sbs: (key) => `https://apis.sbs.co.kr/play-api/1.0/livestream/${key}?protocol=hls&ssl=Y`,
};

export function parseKbs(text) {
  const items = JSON.parse(text).channel_item ?? [];
  const item = items.find((i) => i.media_type === 'radio' && i.service_url) ?? items.find((i) => i.service_url);
  return item?.service_url;
}

// MBC·SBS는 주소만 적힌 텍스트 또는 주소가 든 JSON(P)을 돌려준다.
export function parseFirstUrl(text) {
  return text.replaceAll('\\/', '/').match(/https?:\/\/[^\s"'<>\\]+/)?.[0];
}

export async function resolveStream(station) {
  if (station.url) return station.url;
  const endpoint = ENDPOINTS[station.resolver];
  if (!endpoint) throw new Error(`알 수 없는 resolver: ${station.resolver}`);
  const text = await getText(endpoint(station.key));
  const url = station.resolver === 'kbs' ? parseKbs(text) : parseFirstUrl(text);
  if (!url) throw new Error('응답에 재생 주소가 없습니다');
  return url;
}
