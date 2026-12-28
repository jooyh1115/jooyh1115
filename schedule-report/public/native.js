// 안드로이드 쪽 기능(window.Native)을 감싼다.
const waiting = new Map();
let next = 0;

window.nativeDone = (id, reply) => {
  const { resolve, reject } = waiting.get(id);
  waiting.delete(id);
  if (reply.error) return reject(new Error(`일정 사이트에 연결하지 못했습니다 (${reply.error})`));
  resolve({ status: reply.status, headers: reply.headers, bytes: Uint8Array.from(atob(reply.body), (c) => c.charCodeAt(0)) });
};

export const send = (request) => new Promise((resolve, reject) => {
  const id = ++next;
  waiting.set(id, { resolve, reject });
  window.Native.request(id, JSON.stringify(request));
});
export const print = (title) => window.Native.print(title);
export const saveText = (name, text) => window.Native.saveText(name, text);
export const busy = (on) => window.Native.busy(on);
