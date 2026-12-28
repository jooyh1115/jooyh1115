// 안드로이드 쪽 기능(window.Native)을 감싼다.
const waiting = new Map();
let next = 0;

window.nativeDone = (id, reply) => {
  const { resolve, reject } = waiting.get(id);
  waiting.delete(id);
  if (reply.error) return reject(new Error(`일정 사이트에 연결하지 못했습니다 (${reply.error})`));
  resolve({ status: reply.status, headers: reply.headers, bytes: Uint8Array.from(atob(reply.body), (c) => c.charCodeAt(0)) });
};

let loggedIn = null;
window.nativeLogin = (reply) => {
  const { resolve, reject } = loggedIn;
  if (reply.error) reject(new Error(reply.error)); else resolve(reply);
};
// 사이트의 로그인 화면을 열어 { url, cookie, agent }를 받는다.
export const siteLogin = (id, password) => new Promise((resolve, reject) => {
  loggedIn = { resolve, reject };
  window.Native.login(id, password);
});

export const send = (request) => new Promise((resolve, reject) => {
  const id = ++next;
  waiting.set(id, { resolve, reject });
  window.Native.request(id, JSON.stringify(request));
});
export function saveFile(name, type, bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  window.Native.saveFile(name, type, btoa(binary));
}
export const busy = (on) => window.Native.busy(on);
