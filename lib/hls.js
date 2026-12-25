import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// 서버가 직접 서명한 주소만 중계한다. 서명이 없으면 누구나 쓰는 공개 프록시가 되어 버린다.
const secret = randomBytes(32);
const sign = (url) => createHmac('sha256', secret).update(url).digest('base64url');

export function proxyPath(url) {
  return `/hls?u=${encodeURIComponent(url)}&s=${sign(url)}`;
}

export function verify(url, signature) {
  if (!/^https?:\/\//.test(url ?? '')) return false;
  const a = Buffer.from(sign(url));
  const b = Buffer.from(signature ?? '');
  return a.length === b.length && timingSafeEqual(a, b);
}

export function isPlaylist(url, contentType = '') {
  return /mpegurl/i.test(contentType) || /\.m3u8?$/i.test(new URL(url).pathname);
}

export function rewritePlaylist(text, baseUrl) {
  const wrap = (ref) => {
    const abs = new URL(ref, baseUrl).href;
    return /^https?:/.test(abs) ? proxyPath(abs) : ref;
  };
  return text.split(/\r?\n/).map((line) => {
    if (!line.trim()) return line;
    if (line.startsWith('#')) return line.replace(/URI="([^"]+)"/g, (_, ref) => `URI="${wrap(ref)}"`);
    return wrap(line.trim());
  }).join('\n');
}
