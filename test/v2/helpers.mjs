// A fake fetch that serves recorded API answers and fixture files, so tests
// never touch the network.
import { readFileSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { makeClient } from '../../src/v2/http.mjs';

export const FIX = fileURLToPath(new URL('./fixtures/', import.meta.url));
export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const fixture = (name) => JSON.parse(readFileSync(join(FIX, name), 'utf8'));
export const blob = (name) => readFileSync(join(FIX, 'blobs', name));
export const tmp = () => mkdtempSync(join(tmpdir(), 'odysseus-test-'));

const BLOB_BY_URL = [
  [/Rain%20on%20a%20tin%20roof\.ogg$/, 'rain.ogg'],
  [/Night%20train%20passing\.ogg$/, 'train.ogg'],
  [/Market%20crowd\.ogg$/, 'sa.ogg'],
  [/Old%20clock%20ticking\.ogg$/, 'pd.ogg'],
  [/household-foley-2019\/door%20knock\.mp3$/, 'ia-door.mp3'],
  [/household-foley-2019\/steps\/footsteps%20wood\.mp3$/, 'ia-steps.mp3'],
  [/nc-sounds\/nc\.mp3$/, 'ia-nc.mp3'],
];

function respond(body, status = 200) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
  return {
    ok: status < 400,
    status,
    headers: { get: (h) => (h === 'content-length' ? String(buf.length) : null) },
    json: async () => JSON.parse(buf.toString('utf8')),
    arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length),
  };
}

/** overrides: { [urlSubstring]: Buffer | object | number(status) } checked first. */
export function fakeFetch(overrides = {}) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, ua: init?.headers?.['user-agent'] });
    for (const [needle, v] of Object.entries(overrides)) {
      if (url.includes(needle)) return typeof v === 'number' ? respond({}, v) : respond(v);
    }
    if (url.startsWith('https://commons.wikimedia.org/w/api.php')) return respond(fixture('commons-search.json'));
    if (url.startsWith('https://archive.org/advancedsearch.php')) return respond(fixture('ia-search.json'));
    const meta = /^https:\/\/archive\.org\/metadata\/(.+)$/.exec(url);
    if (meta) return respond(fixture(`ia-${decodeURIComponent(meta[1])}.json`));
    for (const [re, name] of BLOB_BY_URL) if (re.test(url)) return respond(blob(name));
    return respond({}, 404);
  };
  return { fetch, calls };
}

export const client = (overrides) => {
  const f = fakeFetch(overrides);
  return { client: makeClient({ fetch: f.fetch, minIntervalMs: 0 }), calls: f.calls };
};
