#!/usr/bin/env node
// Odysseus v2 command line. Run `node src/v2/cli.mjs help` for usage.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { loadPolicy } from './policy.mjs';
import { loadVocabulary } from './records.mjs';
import { loadIndex, saveIndex, findRecord } from './index-store.mjs';
import { makeClient } from './http.mjs';
import { provider } from './providers/index.mjs';
import { ingest } from './ingest.mjs';
import { searchIndex } from './search.mjs';
import { review, retag, replace } from './review.mjs';
import { cacheStore, loadArchive } from './store.mjs';
import { lock, applyPins } from './lock.mjs';
import { resolve } from './resolve.mjs';
import { doctor } from './doctor.mjs';
import { writeNew, json } from './fsutil.mjs';

const USAGE = `odysseus (v2, phase 1: Wikimedia Commons and Internet Archive, no keys)

  ingest PROVIDER --query TEXT [--kind audio] [--limit 20] [--tag T]... [--keep-blocked]
      Search commons or archive-org and add what passes policy/licences.json to index/.
  search [TEXT] [--kind audio] [--state auditioned] [--licence CC0-1.0] [--tag T]... [--limit 20]
      Search the local index.
  show REF                       Print one record (REF is provider:id or provider:id@version).
  audition REF                   Download the file to the cache and print its path to listen to.
  review REF auditioned|retired [--note TEXT]
  tag REF +tag -tag ...          Change controlled tags.
  lock SPEC [--out FILE] [--draft]
      Download, pin SHA-256, archive, and write locks/<production>.json (never overwrites).
  resolve LOCK TARGET [--offline]
      Write the packet: sources/, source-manifest.json, CREDITS.txt, LICENSE-NOTICES.txt.
  doctor                         Check the index, the policy and that locked files are archived.

Settings: odysseus.local.json (archive), ODYSSEUS_CACHE, ODYSSEUS_USER_AGENT,
ODYSSEUS_HOME (data folder, default this repository).`;

// Data lives in the repository: index/, locks/, policy/, vocabulary/.
const ROOT = process.env.ODYSSEUS_HOME || fileURLToPath(new URL('../../', import.meta.url));
const at = (...parts) => join(ROOT, ...parts);
const INDEX = at('index');
const archive = () => loadArchive(process.env.ODYSSEUS_CONFIG || at('odysseus.local.json'));

const print = (v) => process.stdout.write(json(v));
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));

async function main(argv) {
  const [command, ...rest] = argv;
  const { values: o, positionals: p } = parseArgs({
    args: rest,
    allowPositionals: true,
    options: {
      query: { type: 'string' }, kind: { type: 'string', default: 'audio' }, limit: { type: 'string' },
      tag: { type: 'string', multiple: true, default: [] }, state: { type: 'string' }, licence: { type: 'string' },
      note: { type: 'string', default: '' }, out: { type: 'string' }, draft: { type: 'boolean', default: false },
      offline: { type: 'boolean', default: false }, 'keep-blocked': { type: 'boolean', default: false },
    },
  });
  const limit = o.limit ? Number(o.limit) : 20;
  const policy = () => loadPolicy(at('policy', 'licences.json'));
  const vocabulary = () => loadVocabulary(at('vocabulary', 'tags.json'));

  switch (command) {
    case 'ingest': {
      if (!p[0] || !o.query) throw Error('usage: ingest PROVIDER --query TEXT');
      const { records, summary } = await ingest({
        provider: provider(p[0]), client: makeClient(), query: o.query, kind: o.kind, limit,
        tags: o.tag, keepBlocked: o['keep-blocked'], index: loadIndex(INDEX), policy: policy(), vocabulary: vocabulary(),
      });
      saveIndex(records, INDEX);
      print(summary);
      break;
    }
    case 'search':
      print(searchIndex(loadIndex(INDEX), p.join(' '), { kind: o.kind, state: o.state, licence: o.licence, tags: o.tag, limit }));
      break;
    case 'show':
      print(findRecord(loadIndex(INDEX), p[0]));
      break;
    case 'audition': {
      const r = findRecord(loadIndex(INDEX), p[0]);
      const cache = cacheStore();
      const hash = cache.put(await makeClient().getBytes(r.retrieval.previewUrl || r.retrieval.url));
      print({ ref: `${r.id}@${r.version}`, file: cache.path(hash), landingUrl: r.landingUrl, licence: r.licence.id, next: `review ${r.id}@${r.version} auditioned --note "..."` });
      break;
    }
    case 'review': {
      const index = loadIndex(INDEX);
      const updated = review(findRecord(index, p[0]), p[1], { note: o.note, policy: policy() });
      saveIndex(replace(index, updated), INDEX);
      print({ ref: `${updated.id}@${updated.version}`, state: updated.state });
      break;
    }
    case 'tag': {
      const index = loadIndex(INDEX);
      const updated = retag(findRecord(index, p[0]), p.slice(1), vocabulary());
      saveIndex(replace(index, updated), INDEX);
      print({ ref: `${updated.id}@${updated.version}`, tags: updated.tags });
      break;
    }
    case 'lock': {
      if (!p[0]) throw Error('usage: lock SPEC [--out FILE] [--draft]');
      const spec = readJson(p[0]);
      const out = o.out || at('locks', `${spec.production}.json`);
      if (existsSync(out)) throw Error(`${out} already exists; locks are never overwritten`);
      const index = loadIndex(INDEX);
      const { lock: l, warnings, pins } = await lock(spec, {
        index, policy: policy(), client: makeClient(), cache: cacheStore(), archive: archive(), draft: o.draft,
      });
      writeNew(out, json(l));
      if (pins.length) saveIndex(applyPins(index, pins), INDEX);
      print({ lock: out, entries: l.entries.length, archived: l.archived, warnings });
      break;
    }
    case 'resolve': {
      if (!p[0] || !p[1]) throw Error('usage: resolve LOCK TARGET [--offline]');
      print(await resolve(readJson(p[0]), p[1], { cache: cacheStore(), archive: archive(), client: o.offline ? null : makeClient() }));
      break;
    }
    case 'doctor': {
      const report = doctor({ index: loadIndex(INDEX), policy: policy(), vocabulary: vocabulary(), locksDir: at('locks'), archive: archive() });
      print(report);
      if (!report.ok) process.exitCode = 1;
      break;
    }
    case undefined:
    case 'help':
      console.log(USAGE);
      break;
    default:
      throw Error(`unknown command ${command}\n\n${USAGE}`);
  }
}

main(process.argv.slice(2)).catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
