import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, mkdirSync, writeFileSync, readdirSync, cpSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { identifyLicence, checkLicence, loadPolicy } from '../../src/v2/policy.mjs';
import { loadVocabulary, mapTags, parseRef } from '../../src/v2/records.mjs';
import { loadIndex, saveIndex, findRecord, mergeIngested, checkIndex } from '../../src/v2/index-store.mjs';
import { ingest } from '../../src/v2/ingest.mjs';
import * as commons from '../../src/v2/providers/commons.mjs';
import * as archiveOrg from '../../src/v2/providers/archive-org.mjs';
import { review, retag, replace } from '../../src/v2/review.mjs';
import { searchIndex } from '../../src/v2/search.mjs';
import { cacheStore, dirArchive, rcloneArchive, sha256 } from '../../src/v2/store.mjs';
import { lock, applyPins } from '../../src/v2/lock.mjs';
import { resolve } from '../../src/v2/resolve.mjs';
import { doctor } from '../../src/v2/doctor.mjs';
import { makeClient } from '../../src/v2/http.mjs';
import { client, fakeFetch, blob, fixture, tmp, ROOT } from './helpers.mjs';

const policy = loadPolicy(join(ROOT, 'policy/licences.json'));
const vocabulary = loadVocabulary(join(ROOT, 'vocabulary/tags.json'));
const NOW = new Date('2026-12-13T08:00:00Z');

async function indexed() {
  const { client: c } = client();
  let index = [];
  for (const p of [commons, archiveOrg]) {
    ({ records: index } = await ingest({ provider: p, client: c, query: 'test', index, policy, vocabulary, now: NOW }));
  }
  return index;
}

test('licence ids from URLs and provider names', () => {
  const cases = [
    [{ url: 'http://creativecommons.org/publicdomain/zero/1.0/deed.en' }, 'CC0-1.0'],
    [{ url: 'https://creativecommons.org/publicdomain/mark/1.0/' }, 'LicenseRef-PDM-1.0'],
    [{ url: 'https://creativecommons.org/licenses/by/4.0' }, 'CC-BY-4.0'],
    [{ url: 'https://creativecommons.org/licenses/by-sa/3.0/' }, 'CC-BY-SA-3.0'],
    [{ url: 'http://creativecommons.org/licenses/by-nc-nd/2.0/' }, 'CC-BY-NC-ND-2.0'],
    [{ name: 'cc-by-4.0' }, 'CC-BY-4.0'],
    [{ name: 'cc0' }, 'CC0-1.0'],
    [{ name: 'pd' }, 'LicenseRef-PD'],
    [{ name: 'PD-USGov-NASA' }, 'LicenseRef-PD-USGov'],
    [{ name: 'GFDL' }, null],
    [{}, null],
  ];
  for (const [input, want] of cases) assert.equal(identifyLicence(input), want, JSON.stringify(input));
});

test('policy blocks ShareAlike, NonCommercial, NoDerivatives and unknown, and needs credit for CC BY', () => {
  const base = { landingUrl: 'https://x', author: { name: 'A' } };
  const check = (licence) => checkLicence({ ...base, licence }, policy);
  assert.equal(check({ id: 'CC0-1.0', url: 'https://c' }).ok, true);
  assert.match(check({ id: 'CC-BY-SA-4.0', url: 'u' }).reasons.join(), /ShareAlike/);
  assert.match(check({ id: 'CC-BY-NC-ND-4.0', url: 'u' }).reasons.join(), /NonCommercial.*NoDerivatives/);
  assert.match(check({ id: null }).reasons.join(), /could not be identified/);
  assert.match(check({ id: 'CC-BY-4.0', url: 'u' }).reasons.join(), /attribution/);
  assert.equal(checkLicence({ landingUrl: 'https://x', author: {}, licence: { id: 'CC-BY-4.0', url: 'u', attribution: 'a' } }, policy).ok, false);
  assert.match(check({ id: 'CC-BY-4.0', attribution: 'a' }).reasons.join(), /no licence URL/);
  const pd = check({ id: 'LicenseRef-PD', url: null });
  assert.equal(pd.ok, true, 'a public-domain mark needs no licence URL');
  assert.match(pd.warnings.join(), /read the file page/);
});

test('Commons ingest keeps allowed files, maps tags and decodes the artist', async () => {
  const { client: c, calls } = client();
  const { records, summary } = await ingest({ provider: commons, client: c, query: 'night sounds', index: [], policy, vocabulary, now: NOW });
  assert.equal(summary.found, 4);
  assert.deepEqual(summary.blocked.map((b) => b.licence), ['CC-BY-SA-4.0']);
  assert.deepEqual(records.map((r) => r.id), ['commons:1001', 'commons:1002', 'commons:1004']);
  const [rain, train, clock] = records;
  assert.equal(clock.licence.id, 'LicenseRef-PD');
  assert.deepEqual(clock.tags, ['mechanical']);
  assert.match(clock.review[0].note, /read the file page/);
  assert.equal(rain.licence.id, 'CC0-1.0');
  assert.deepEqual(rain.tags, ['field-recording', 'rain']);
  assert.equal(rain.tech.durationSec, 42.5);
  assert.equal(train.author.name, 'Nguyễn & Co');
  assert.equal(train.state, 'licence-ok');
  assert.deepEqual(train.tags, ['transport']);
  assert.match(train.licence.attribution, /"Night train passing" by Nguyễn & Co, CC BY 4.0 \(https:\/\/creativecommons\.org\/licenses\/by\/4\.0\), via Wikimedia Commons/);
  assert.match(calls[0].url, /gsrsearch=night\+sounds\+filetype%3Aaudio/);
  assert.match(calls[0].ua, /^odysseus-media-storage\//);
});

test('a blocked file is kept only with --keep-blocked, in state indexed, and cannot be auditioned', async () => {
  const { client: c } = client();
  const { records } = await ingest({ provider: commons, client: c, query: 'x', index: [], policy, vocabulary, keepBlocked: true, now: NOW });
  const sa = records.find((r) => r.id === 'commons:1003');
  assert.equal(sa.state, 'indexed');
  assert.match(sa.review[0].note, /ShareAlike/);
  assert.throws(() => review(sa, 'auditioned'), /needs licence-ok/);
});

test('Internet Archive ingest makes one record per original audio file', async () => {
  const { client: c } = client();
  const { records, summary } = await ingest({ provider: archiveOrg, client: c, query: 'door', index: [], policy, vocabulary, now: NOW });
  assert.equal(summary.found, 3);
  assert.deepEqual(summary.blocked.map((b) => b.licence), ['CC-BY-NC-3.0']);
  const ids = records.map((r) => r.id).sort();
  assert.deepEqual(ids, ['archive-org:household-foley-2019/door knock.mp3', 'archive-org:household-foley-2019/steps/footsteps wood.mp3']);
  const door = records.find((r) => r.id.endsWith('door knock.mp3'));
  assert.equal(door.retrieval.url, 'https://archive.org/download/household-foley-2019/door%20knock.mp3');
  assert.equal(door.title, 'Household foley: Door knock');
  assert.equal(door.tech.durationSec, 3);
  assert.equal(door.author.name, 'Ada Recordist');
  assert.match(door.licence.evidence.source, /declared by the uploader/);
  assert.ok(door.tags.includes('door'));
  assert.equal(parseRef(`${door.id}@1`).id, door.id);
});

test('re-ingest leaves unchanged records alone and versions changed files', async () => {
  const index = await indexed();
  const rain = findRecord(index, 'commons:1001');
  const reviewed = replace(index, review(rain, 'auditioned', { policy, now: NOW }));
  const again = mergeIngested(reviewed, [{ ...rain, review: [], state: 'licence-ok' }]);
  assert.deepEqual(again.summary.unchanged, ['commons:1001@1']);
  assert.equal(findRecord(again.records, 'commons:1001').state, 'auditioned');
  const changed = mergeIngested(reviewed, [{ ...rain, fingerprint: { sha1: 'f'.repeat(40) } }]);
  assert.deepEqual(changed.summary.newVersion, ['commons:1001@2']);
  assert.equal(findRecord(changed.records, 'commons:1001').version, 2);
  assert.equal(findRecord(changed.records, 'commons:1001@1').state, 'auditioned');
});

test('index round-trips through JSONL files and passes its own check', async () => {
  const dir = tmp();
  const index = await indexed();
  saveIndex(index, dir);
  assert.deepEqual(readdirSync(dir).sort(), ['archive-org.jsonl', 'commons.jsonl']);
  const back = loadIndex(dir);
  assert.equal(back.length, index.length);
  assert.deepEqual(checkIndex(back, vocabulary), []);
  writeFileSync(join(dir, 'commons.jsonl'), '{"id":"broken"\n');
  assert.throws(() => loadIndex(dir), /commons\.jsonl:1/);
});

test('review moves forward only and tags stay in the vocabulary', async () => {
  const index = await indexed();
  const rain = findRecord(index, 'commons:1001');
  const a = review(rain, 'auditioned', { note: 'clean loop', now: NOW });
  assert.equal(a.state, 'auditioned');
  assert.throws(() => review(a, 'auditioned'), /needs licence-ok/);
  assert.throws(() => review(rain, 'licence-ok'), /review can set/);
  const retired = review(a, 'retired');
  assert.throws(() => review(retired, 'auditioned'), /is retired/);
  assert.deepEqual(retag(rain, ['+night', '-rain'].slice(1), vocabulary).tags, ['field-recording']);
  assert.throws(() => retag(rain, ['+night'], vocabulary), /not in vocabulary/);
});

test('local search ranks by matching words and filters', async () => {
  const index = await indexed();
  const hits = searchIndex(index, 'rain tin');
  assert.equal(hits[0].ref, 'commons:1001@1');
  assert.deepEqual(searchIndex(index, '', { licence: 'CC-BY-4.0' }).map((h) => h.ref).sort(), [
    'archive-org:household-foley-2019/door knock.mp3@1',
    'archive-org:household-foley-2019/steps/footsteps wood.mp3@1',
    'commons:1002@1',
  ]);
  assert.deepEqual(searchIndex(index, '', { tags: ['transport'] }).map((h) => h.ref), ['commons:1002@1']);
});

const spec = {
  production: 'ep-test',
  slots: [
    { slot: 'bed-rain', ref: 'commons:1001', use: 'under the intro' },
    { slot: 'door', ref: 'archive-org:household-foley-2019/door knock.mp3@1' },
  ],
};

async function locked({ draft = false } = {}) {
  const index = await indexed();
  const cache = cacheStore(tmp());
  const archive = dirArchive(tmp());
  const { client: c, calls } = client();
  const { lock: l, warnings } = await lock(spec, { index, policy, client: c, cache, archive, draft, now: NOW });
  return { index, cache, archive, l, warnings, calls };
}

test('lock pins SHA-256 and size, archives the bytes and copies the credits', async () => {
  const { l, archive, cache, warnings } = await locked();
  assert.equal(l.archived, true);
  assert.equal(l.entries.length, 2);
  const [rain, door] = l.entries;
  assert.equal(rain.ref, 'commons:1001@1');
  assert.equal(rain.sha256, sha256(blob('rain.ogg')));
  assert.equal(rain.bytes, blob('rain.ogg').length);
  assert.equal(rain.ext, 'ogg');
  assert.equal(door.ext, 'mp3');
  assert.match(door.licence.attribution, /Ada Recordist/);
  assert.ok(archive.has(rain.sha256) && archive.has(door.sha256));
  assert.ok(cache.get(door.sha256));
  assert.equal(rain.licence.checkedAt, NOW.toISOString());
  assert.equal(rain.licence.providerRevision, '2021-05-04T10:00:00Z');
  assert.equal(rain.landingUrl, 'https://commons.wikimedia.org/wiki/File%3ARain_on_a_tin_roof.ogg');
  assert.equal(warnings.filter((w) => /not been auditioned/.test(w)).length, 2);
});

test('lock refuses no archive, blocked states, changed files and a stricter policy', async () => {
  const index = await indexed();
  const cache = cacheStore(tmp());
  const { client: c } = client();
  await assert.rejects(lock(spec, { index, policy, client: c, cache, archive: null }), /no archive configured/);
  const draft = await lock(spec, { index, policy, client: c, cache, archive: null, draft: true, now: NOW });
  assert.equal(draft.lock.archived, false);

  const retired = replace(index, review(findRecord(index, 'commons:1001'), 'retired'));
  await assert.rejects(lock(spec, { index: retired, policy, client: c, cache, draft: true }), /is retired/);

  const { client: swapped } = client({ 'Rain%20on': Buffer.from('different bytes') });
  await assert.rejects(lock(spec, { index, policy, client: swapped, cache, draft: true }), /no longer matches the indexed SHA-1/);

  const strict = structuredClone(policy);
  delete strict.allow['CC-BY-4.0'];
  await assert.rejects(lock(spec, { index, policy: strict, client: c, cache, draft: true }), /fails the current licence policy/);

  await assert.rejects(lock({ ...spec, slots: [spec.slots[0], spec.slots[0]] }, { index, policy, client: c, cache, draft: true }), /appears twice/);
  await assert.rejects(lock({ ...spec, production: '../x' }, { index, policy, client: c, cache, draft: true }), /simple name/);
});

test('lock re-reads the licence from the provider and refuses an upstream change', async () => {
  const index = await indexed();
  const changed = fixture('commons-search.json');
  const train = changed.query.pages.find((p) => p.pageid === 1002).imageinfo[0].extmetadata;
  train.LicenseUrl.value = 'https://creativecommons.org/licenses/by-nc/4.0';
  train.License.value = 'cc-by-nc-4.0';
  const { client: c } = client({ 'pageids=1002': changed });
  const trainSpec = { production: 'ep-test', slots: [{ slot: 'train', ref: 'commons:1002@1' }] };
  await assert.rejects(lock(trainSpec, { index, policy, client: c, cache: cacheStore(tmp()), draft: true }), /licence changed upstream from CC-BY-4.0 to CC-BY-NC-4.0/);

  const gone = { query: { pages: [] } };
  const { client: c2 } = client({ 'pageids=1002': gone });
  await assert.rejects(lock(trainSpec, { index, policy, client: c2, cache: cacheStore(tmp()), draft: true }), /no longer at commons/);
});

test('without a provider fingerprint the first lock pins the bytes for that version', async () => {
  const index = (await indexed()).map((r) => (r.id === 'commons:1001' ? { ...r, fingerprint: {} } : r));
  const rainSpec = { production: 'ep-test', slots: [{ slot: 'rain', ref: 'commons:1001@1' }] };
  const first = await lock(rainSpec, { index, policy, client: client().client, cache: cacheStore(tmp()), draft: true, now: NOW });
  assert.deepEqual(first.pins.map((p) => [p.ref, p.sha256]), [['commons:1001@1', sha256(blob('rain.ogg'))]]);
  const pinned = applyPins(index, first.pins);
  assert.equal(findRecord(pinned, 'commons:1001@1').fingerprint.sha256, sha256(blob('rain.ogg')));
  const again = await lock(rainSpec, { index: pinned, policy, client: client().client, cache: cacheStore(tmp()), draft: true, now: NOW });
  assert.deepEqual(again.pins, []);
  const { client: swapped } = client({ 'Rain%20on': Buffer.from('other bytes') });
  await assert.rejects(lock(rainSpec, { index: pinned, policy, client: swapped, cache: cacheStore(tmp()), draft: true }), /never names two files/);
});

test('resolve writes the packet with manifest, credits and notices', async () => {
  const { l, cache, archive } = await locked();
  const target = join(tmp(), 'packet');
  const out = await resolve(l, target, { cache, archive });
  assert.deepEqual(out.sources, { 'bed-rain': 'cache', door: 'cache' });
  assert.deepEqual(readdirSync(join(target, 'sources')).sort(), [
    'bed-rain--commons-1001.ogg',
    'door--archive-org-household-foley-2019_door_knock.mp3',
  ]);
  const m = JSON.parse(readFileSync(join(target, 'source-manifest.json'), 'utf8'));
  assert.equal(m.assets[0].file, 'sources/bed-rain--commons-1001.ogg');
  assert.equal(m.assets[0].licence.creditRequired, false);
  assert.equal(m.assets[1].licence.creditRequired, true);
  assert.equal(m.assets[1].upstream.landingUrl, 'https://archive.org/details/household-foley-2019');
  const credits = readFileSync(join(target, 'CREDITS.txt'), 'utf8');
  assert.match(credits, /Required credits[\s\S]*Ada Recordist[\s\S]*Public domain or CC0[\s\S]*Rain on a tin roof/);
  assert.match(readFileSync(join(target, 'LICENSE-NOTICES.txt'), 'utf8'), /CC BY 4\.0 <https:\/\/creativecommons\.org\/licenses\/by\/4\.0\/>/);
  await assert.rejects(resolve(l, target, { cache, archive }), /already exists/);
});

test('resolve falls back to the archive, then the provider, and never accepts other bytes', async () => {
  const { l, archive } = await locked();
  const fromArchive = await resolve(l, join(tmp(), 'p'), { cache: cacheStore(tmp()), archive });
  assert.deepEqual(fromArchive.sources, { 'bed-rain': 'archive', door: 'archive' });

  const { client: c } = client();
  const fromProvider = await resolve(l, join(tmp(), 'p'), { cache: cacheStore(tmp()), client: c });
  assert.deepEqual(fromProvider.sources, { 'bed-rain': 'provider', door: 'provider' });

  const { client: swapped } = client({ 'door%20knock': Buffer.from('replaced upstream') });
  const parent = tmp();
  await assert.rejects(resolve(l, join(parent, 'p'), { cache: cacheStore(tmp()), client: swapped }), /never re-pinned/);
  assert.deepEqual(readdirSync(parent), [], 'no packet or scratch folder is left behind');

  await assert.rejects(resolve(l, join(tmp(), 'p'), { cache: cacheStore(tmp()) }), /network fetch is off/);
});

test('doctor reports locks whose files are missing from the archive', async () => {
  const { l, index } = await locked();
  const locksDir = tmp();
  writeFileSync(join(locksDir, 'ep-test.json'), JSON.stringify(l));
  const ok = doctor({ index, policy, vocabulary, locksDir, archive: (await locked()).archive });
  assert.equal(ok.ok, true);
  const empty = doctor({ index, policy, vocabulary, locksDir, archive: dirArchive(tmp()) });
  assert.equal(empty.ok, false);
  assert.match(empty.problems.join('\n'), /bed-rain .* is missing/);
  const bad = doctor({ index: [{ ...index[0], tags: ['nope'] }], policy, vocabulary, locksDir: tmp(), archive: null });
  assert.match(bad.problems.join(), /tag nope/);
});

test('rclone archive builds safe commands', () => {
  const runs = [];
  const exec = (cmd, args) => { runs.push([cmd, ...args]); if (args[0] === 'lsf') throw Error('not found'); return ''; };
  const a = rcloneArchive('gdrive:odysseus/archive/', { exec });
  const hash = 'a'.repeat(64);
  a.put(hash, Buffer.from('x'));
  assert.deepEqual(runs[0], ['rclone', 'lsf', '--files-only', `gdrive:odysseus/archive/sha256/${hash}`]);
  assert.equal(runs[1][0], 'rclone');
  assert.deepEqual(runs[1].slice(1, 3), ['copyto', '--immutable']);
  assert.equal(runs[1].at(-1), `gdrive:odysseus/archive/sha256/${hash}`);
  assert.throws(() => rcloneArchive('not a remote'), /rclone remote/);
  assert.throws(() => a.has('../../etc'), /bad sha256/);
});

test('http client refuses plain http and reports HTTP errors', async () => {
  const { fetch } = fakeFetch({ 'missing': 404 });
  const c = makeClient({ fetch, minIntervalMs: 0 });
  await assert.rejects(c.getJson('http://example.org/x'), /non-https/);
  await assert.rejects(c.getJson('https://example.org/missing'), /HTTP 404/);
});

test('CLI search and doctor run against a data folder', () => {
  const home = tmp();
  for (const d of ['policy', 'vocabulary']) cpSync(join(ROOT, d), join(home, d), { recursive: true });
  const run = (...args) => spawnSync(process.execPath, [join(ROOT, 'src/v2/cli.mjs'), ...args], { env: { ...process.env, ODYSSEUS_HOME: home, ODYSSEUS_CONFIG: join(home, 'none.json') }, encoding: 'utf8' });
  const help = run('help');
  assert.equal(help.status, 0);
  assert.match(help.stdout, /ingest PROVIDER/);
  assert.deepEqual(JSON.parse(run('search', 'rain').stdout), []);
  assert.equal(JSON.parse(run('doctor').stdout).ok, true);
  const bad = run('ingest', 'freesound', '--query', 'x');
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /unknown provider freesound/);
});
