// Shape of an index record, references, and the tag vocabulary.
import { readFileSync } from 'node:fs';

export const STATES = ['indexed', 'licence-ok', 'auditioned', 'retired'];
export const KINDS = ['audio', 'image', 'video'];

/** "commons:123@2" -> { id: "commons:123", version: 2 }; version is null when absent. */
export function parseRef(ref) {
  const m = /^([a-z0-9-]+):(.+?)(?:@(\d+))?$/.exec(String(ref));
  if (!m) throw Error(`bad reference ${ref}; expected provider:id or provider:id@version`);
  return { id: `${m[1]}:${m[2]}`, provider: m[1], version: m[3] ? Number(m[3]) : null };
}

export const refOf = (r) => `${r.id}@${r.version}`;

export function validateRecord(r, vocabulary) {
  const problems = [];
  const need = (cond, msg) => { if (!cond) problems.push(msg); };
  need(typeof r.id === 'string' && r.id === `${r.provider}:${r.providerId}`, 'id must be provider:providerId');
  need(Number.isInteger(r.version) && r.version >= 1, 'version must be a positive integer');
  need(KINDS.includes(r.kind), `kind must be one of ${KINDS.join(', ')}`);
  need(typeof r.title === 'string' && r.title.length > 0, 'title is required');
  need(/^https:\/\//.test(r.landingUrl || ''), 'landingUrl must be https');
  need(/^https:\/\//.test(r.retrieval?.url || ''), 'retrieval.url must be https');
  need(r.licence && typeof r.licence === 'object', 'licence is required');
  need(STATES.includes(r.state), `state must be one of ${STATES.join(', ')}`);
  need(Array.isArray(r.tags), 'tags must be an array');
  need(Array.isArray(r.review), 'review must be an array');
  if (vocabulary && Array.isArray(r.tags)) {
    for (const t of r.tags) need(t in vocabulary.tags, `tag ${t} is not in vocabulary/tags.json`);
  }
  return problems;
}

export function loadVocabulary(path = 'vocabulary/tags.json') {
  return JSON.parse(readFileSync(path, 'utf8'));
}

const norm = (s) => ` ${String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;

/** Map free-text provider tags and the title onto controlled tags. */
export function mapTags(texts, vocabulary) {
  const hay = texts.map(norm).join('|');
  const out = [];
  for (const [tag, def] of Object.entries(vocabulary.tags)) {
    const words = [tag, ...(def.synonyms || [])];
    if (words.some((w) => hay.includes(norm(w)))) out.push(tag);
  }
  return out.sort();
}
