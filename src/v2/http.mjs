// HTTP client with a pluggable fetch (tests pass a fake one) and a polite
// per-host delay between requests.
const DEFAULT_UA = 'odysseus-media-storage/2.0 (licensed media link index)';

export function makeClient({
  fetch = globalThis.fetch,
  minIntervalMs = Number(process.env.ODYSSEUS_MIN_INTERVAL_MS ?? 1000),
  userAgent = process.env.ODYSSEUS_USER_AGENT || DEFAULT_UA,
  maxBytes = 1024 * 1024 * 1024,
} = {}) {
  const lastHit = new Map();

  async function wait(url) {
    const host = new URL(url).host;
    const gap = Date.now() - (lastHit.get(host) ?? 0);
    if (gap < minIntervalMs) await new Promise((r) => setTimeout(r, minIntervalMs - gap));
    lastHit.set(host, Date.now());
  }

  async function get(url) {
    if (!/^https:\/\//.test(url)) throw Error(`refusing non-https URL ${url}`);
    await wait(url);
    const res = await fetch(url, { headers: { 'user-agent': userAgent }, redirect: 'follow' });
    if (!res.ok) throw Error(`GET ${url} failed: HTTP ${res.status}`);
    return res;
  }

  return {
    async getJson(url) {
      return (await get(url)).json();
    },
    async getBytes(url) {
      const res = await get(url);
      const len = Number(res.headers?.get?.('content-length') || 0);
      if (len > maxBytes) throw Error(`${url} is ${len} bytes, over the ${maxBytes} byte limit`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > maxBytes) throw Error(`${url} is over the ${maxBytes} byte limit`);
      return buf;
    },
  };
}
