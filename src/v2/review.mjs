// Owner review: states only move forward, and tags stay in the vocabulary.
import { checkLicence } from './policy.mjs';

const NEXT = {
  auditioned: ['licence-ok'],
  retired: ['indexed', 'licence-ok', 'auditioned'],
};

export function review(record, state, { note = '', by = 'owner', now = new Date(), policy } = {}) {
  const from = NEXT[state];
  if (!from) throw Error(`review can set ${Object.keys(NEXT).join(' or ')}, not ${state}`);
  if (!from.includes(record.state)) throw Error(`${record.id}@${record.version} is ${record.state}; ${state} needs ${from.join(' or ')}`);
  if (state === 'auditioned' && policy) {
    const v = checkLicence(record, policy);
    if (!v.ok) throw Error(`${record.id}@${record.version} no longer passes the licence policy: ${v.reasons.join('; ')}`);
  }
  return { ...record, state, review: [...record.review, { at: now.toISOString(), by, state, note }] };
}

export function retag(record, changes, vocabulary) {
  const tags = new Set(record.tags);
  for (const c of changes) {
    const op = c[0];
    const tag = c.slice(1);
    if (!['+', '-'].includes(op)) throw Error(`tag change ${c} must start with + or -`);
    if (op === '+' && !(tag in vocabulary.tags)) throw Error(`tag ${tag} is not in vocabulary/tags.json`);
    if (op === '+') tags.add(tag);
    else tags.delete(tag);
  }
  return { ...record, tags: [...tags].sort() };
}

/** Swap one version of a record inside the full index. */
export const replace = (records, updated) =>
  records.map((r) => (r.id === updated.id && r.version === updated.version ? updated : r));
