const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';

export function get(url, { timeout = 10_000, headers = {}, signal, body } = {}) {
  const signals = [AbortSignal.timeout(timeout), signal].filter(Boolean);
  return fetch(url, { method: body ? 'POST' : 'GET', body, headers: { 'user-agent': UA, ...headers }, signal: AbortSignal.any(signals) });
}

export async function getText(url, opts) {
  const res = await get(url, opts);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

// 값을 ttl 동안 보관하고, 동시에 들어온 요청은 한 번의 호출로 합친다. 실패는 보관하지 않는다.
export function cached(ttl, fn) {
  const store = new Map();
  return (key) => {
    const hit = store.get(key);
    if (hit && hit.expires > Date.now()) return hit.value;
    const value = Promise.resolve().then(() => fn(key));
    store.set(key, { value, expires: Date.now() + ttl });
    value.catch(() => store.delete(key));
    return value;
  };
}

export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  }));
  return out;
}
