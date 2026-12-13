// Health check: the index is well formed, licence-ok records still pass the
// policy, and every non-draft lock has all its files in the archive.
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { checkIndex, latest } from './index-store.mjs';
import { checkLicence } from './policy.mjs';
import { checkLock } from './lock.mjs';

export function doctor({ index, policy, vocabulary, locksDir = 'locks', archive }) {
  const problems = [...checkIndex(index, vocabulary)];
  const warnings = [];
  for (const r of latest(index)) {
    if (!['licence-ok', 'auditioned'].includes(r.state)) continue;
    const v = checkLicence(r, policy);
    if (!v.ok) problems.push(`${r.id}@${r.version}: is ${r.state} but fails the policy: ${v.reasons.join('; ')}`);
  }
  let locks = 0;
  if (existsSync(locksDir)) {
    for (const name of readdirSync(locksDir).filter((n) => n.endsWith('.json')).sort()) {
      locks++;
      let l;
      try {
        l = checkLock(JSON.parse(readFileSync(join(locksDir, name), 'utf8')));
      } catch (e) {
        problems.push(`${name}: ${e.message}`);
        continue;
      }
      if (l.draft) { warnings.push(`${name}: draft lock, not archived`); continue; }
      if (!archive) { warnings.push(`${name}: no archive configured, so its files were not checked`); continue; }
      for (const e of l.entries) if (!archive.has(e.sha256)) problems.push(`${name}: ${e.slot} (${e.sha256.slice(0, 12)}…) is missing from ${archive.describe}`);
    }
  }
  return { ok: problems.length === 0, records: index.length, locks, problems, warnings };
}
