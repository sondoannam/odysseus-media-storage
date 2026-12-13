// Search a provider and add what passes the licence policy to the index.
import { checkLicence } from './policy.mjs';
import { mapTags } from './records.mjs';
import { mergeIngested } from './index-store.mjs';

/**
 * Returns { records, summary } where records is the new full index.
 * Records that fail the policy are skipped unless keepBlocked is set, in which
 * case they are stored in state "indexed" with the reasons in their review log.
 */
export async function ingest({ provider, client, query, kind = 'audio', limit = 20, tags = [], keepBlocked = false, index, policy, vocabulary, now = new Date() }) {
  for (const t of tags) if (!(t in vocabulary.tags)) throw Error(`tag ${t} is not in vocabulary/tags.json`);
  const found = await provider.search(client, query, { limit, kind, now });
  const kept = [];
  const blocked = [];
  for (const raw of found) {
    const verdict = checkLicence(raw, policy);
    const rec = {
      ...raw,
      tags: [...new Set([...tags, ...mapTags([raw.title, ...raw.providerTags], vocabulary)])].sort(),
      state: verdict.ok ? 'licence-ok' : 'indexed',
      review: [{ at: now.toISOString(), by: 'policy', state: verdict.ok ? 'licence-ok' : 'indexed', note: [...verdict.reasons, ...verdict.warnings].join('; ') || 'passed' }],
    };
    if (verdict.ok || keepBlocked) kept.push(rec);
    if (!verdict.ok) blocked.push({ id: raw.id, title: raw.title, licence: raw.licence.id, reasons: verdict.reasons });
  }
  const merged = mergeIngested(index, kept);
  return { records: merged.records, summary: { found: found.length, ...merged.summary, blocked } };
}
