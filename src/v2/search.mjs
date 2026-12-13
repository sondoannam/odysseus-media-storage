// Search the local index (no network).
import { latest } from './index-store.mjs';

const words = (s) => String(s).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

export function searchIndex(records, query = '', { kind, state, licence, tags = [], includeRetired = false, limit = 20 } = {}) {
  const q = words(query);
  const rows = latest(records).filter((r) =>
    (!kind || r.kind === kind) &&
    (!state || r.state === state) &&
    (!licence || r.licence?.id === licence) &&
    (includeRetired || state === 'retired' || r.state !== 'retired') &&
    tags.every((t) => r.tags.includes(t)));
  const scored = rows.map((r) => {
    const hay = new Set([...words(r.title), ...r.tags.flatMap(words), ...(r.providerTags || []).flatMap(words)]);
    const score = q.filter((w) => hay.has(w)).length;
    return { r, score };
  });
  return scored
    .filter((x) => q.length === 0 || x.score > 0)
    .sort((a, b) => b.score - a.score || (b.r.state === 'auditioned') - (a.r.state === 'auditioned') || (a.r.id < b.r.id ? -1 : 1))
    .slice(0, limit)
    .map(({ r }) => ({ ref: `${r.id}@${r.version}`, state: r.state, kind: r.kind, title: r.title, licence: r.licence?.id, author: r.author?.name, durationSec: r.tech?.durationSec ?? null, tags: r.tags, landingUrl: r.landingUrl }));
}
