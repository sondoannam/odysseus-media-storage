// The link index: one JSONL file per provider under index/, one record per line,
// sorted by id and version. Old versions stay, because locks refer to id@version.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { writeAtomic } from './fsutil.mjs';
import { parseRef, validateRecord } from './records.mjs';

export function loadIndex(dir = 'index') {
  const records = [];
  if (!existsSync(dir)) return records;
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.jsonl')).sort()) {
    const lines = readFileSync(join(dir, name), 'utf8').split('\n');
    lines.forEach((line, i) => {
      if (!line.trim()) return;
      try {
        records.push(JSON.parse(line));
      } catch {
        throw Error(`${name}:${i + 1} is not valid JSON`);
      }
    });
  }
  return records;
}

const byIdVersion = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : a.version - b.version);

export function saveIndex(records, dir = 'index') {
  const groups = new Map();
  for (const r of records) {
    if (!groups.has(r.provider)) groups.set(r.provider, []);
    groups.get(r.provider).push(r);
  }
  for (const [provider, rows] of groups) {
    rows.sort(byIdVersion);
    writeAtomic(join(dir, `${provider}.jsonl`), rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
  }
}

/** Latest version of each id. */
export function latest(records) {
  const out = new Map();
  for (const r of records) if (!out.has(r.id) || out.get(r.id).version < r.version) out.set(r.id, r);
  return [...out.values()].sort(byIdVersion);
}

/** Find by "provider:id" (latest) or "provider:id@version". */
export function findRecord(records, ref) {
  const { id, version } = parseRef(ref);
  const matches = records.filter((r) => r.id === id);
  if (!matches.length) throw Error(`${ref} is not in the index`);
  if (version === null) return matches.reduce((a, b) => (b.version > a.version ? b : a));
  const hit = matches.find((r) => r.version === version);
  if (!hit) throw Error(`${ref}: version ${version} is not in the index`);
  return hit;
}

const sameSource = (a, b) =>
  a.licence?.id === b.licence?.id &&
  a.retrieval?.url === b.retrieval?.url &&
  (a.fingerprint?.sha1 || null) === (b.fingerprint?.sha1 || null);

/**
 * Merge freshly fetched records into the index.
 * A record already present with the same file and licence is left alone (its
 * review history and owner tags stay). A changed file or licence becomes a new
 * version that starts its review again.
 */
export function mergeIngested(records, incoming) {
  const out = [...records];
  const summary = { added: [], newVersion: [], unchanged: [] };
  for (const rec of incoming) {
    const existing = out.filter((r) => r.id === rec.id);
    if (!existing.length) {
      out.push({ ...rec, version: 1 });
      summary.added.push(`${rec.id}@1`);
      continue;
    }
    const top = existing.reduce((a, b) => (b.version > a.version ? b : a));
    if (sameSource(top, rec)) {
      summary.unchanged.push(`${top.id}@${top.version}`);
      continue;
    }
    const v = top.version + 1;
    out.push({ ...rec, version: v });
    summary.newVersion.push(`${rec.id}@${v}`);
  }
  return { records: out, summary };
}

export function checkIndex(records, vocabulary) {
  const problems = [];
  const seen = new Set();
  for (const r of records) {
    const key = `${r.id}@${r.version}`;
    if (seen.has(key)) problems.push(`${key}: duplicate`);
    seen.add(key);
    for (const p of validateRecord(r, vocabulary)) problems.push(`${key}: ${p}`);
  }
  return problems;
}
