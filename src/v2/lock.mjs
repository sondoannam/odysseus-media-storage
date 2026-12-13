// Lock a production's picks: download each file once, pin its SHA-256 and size,
// keep it in the cache and the archive, and copy what the credits need into the
// lock so later index changes cannot alter it.
import { checkLicence } from './policy.mjs';
import { findRecord } from './index-store.mjs';
import { sha1, sha256 } from './store.mjs';
import { provider as providerByName } from './providers/index.mjs';

const SLOT = /^[a-z0-9][a-z0-9-]{0,62}$/;
const PRODUCTION = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

export function extensionOf(record) {
  const path = new URL(record.retrieval.url).pathname;
  const m = /\.([a-z0-9]{1,5})$/i.exec(decodeURIComponent(path));
  return m ? m[1].toLowerCase() : 'bin';
}

export function checkSpec(spec) {
  if (!PRODUCTION.test(spec?.production || '')) throw Error('spec.production must be a simple name like ep-012');
  if (!Array.isArray(spec.slots) || !spec.slots.length) throw Error('spec.slots must list at least one slot');
  const seen = new Set();
  for (const s of spec.slots) {
    if (!SLOT.test(s.slot || '')) throw Error(`slot "${s.slot}" must be lowercase letters, digits and hyphens`);
    if (seen.has(s.slot)) throw Error(`slot ${s.slot} appears twice`);
    seen.add(s.slot);
    if (!s.ref) throw Error(`slot ${s.slot} has no ref`);
  }
}

/**
 * spec: { production, slots: [{ slot, ref, use? }] }
 * Returns { lock, warnings, pins }. pins are first SHA-256 pins for versions whose
 * provider gives no fingerprint; save them into the index with applyPins.
 */
export async function lock(spec, { index, policy, client, cache, archive, draft = false, now = new Date(), providers = providerByName }) {
  checkSpec(spec);
  if (!draft && !archive) throw Error('no archive configured in odysseus.local.json; set one, or lock with --draft');
  const warnings = [];
  const entries = [];
  const pins = [];
  for (const s of spec.slots) {
    const r = findRecord(index, s.ref);
    const ref = `${r.id}@${r.version}`;
    if (!['licence-ok', 'auditioned'].includes(r.state)) throw Error(`${s.slot}: ${ref} is ${r.state}; only licence-ok or auditioned can be locked`);
    if (r.state === 'licence-ok') warnings.push(`${s.slot}: ${ref} has not been auditioned yet`);

    // The rights snapshot comes from the provider now, not from the index.
    const live = await providers(r.provider).fetchRecord(client, r.providerId, { kind: r.kind, now });
    if (!live) throw Error(`${s.slot}: ${ref} is no longer at ${r.provider}; pick a replacement`);
    if (live.licence.id !== r.licence.id) {
      throw Error(`${s.slot}: ${ref} licence changed upstream from ${r.licence.id} to ${live.licence.id}; ingest it again and review the new version`);
    }
    if (r.fingerprint?.sha1 && live.fingerprint?.sha1 && live.fingerprint.sha1 !== r.fingerprint.sha1) {
      throw Error(`${s.slot}: ${ref} file changed upstream; ingest it again and review the new version`);
    }
    const current = { ...r, author: live.author, licence: live.licence };
    const verdict = checkLicence(current, policy);
    if (!verdict.ok) throw Error(`${s.slot}: ${ref} fails the current licence policy: ${verdict.reasons.join('; ')}`);
    warnings.push(...verdict.warnings.map((w) => `${s.slot}: ${w}`));

    const buf = await client.getBytes(r.retrieval.url);
    const hash = sha256(buf);
    if (r.fingerprint?.sha1) {
      if (sha1(buf) !== r.fingerprint.sha1) throw Error(`${s.slot}: the file at ${r.retrieval.url} no longer matches the indexed SHA-1; ingest it again and review the new version`);
    } else if (r.fingerprint?.sha256) {
      if (hash !== r.fingerprint.sha256) throw Error(`${s.slot}: ${ref} was first locked with other bytes; the same ref never names two files, so ingest it again as a new version`);
    } else if (!pins.some((p) => p.ref === ref)) {
      pins.push({ ref, id: r.id, version: r.version, sha256: hash });
    }
    cache.put(buf);
    if (!draft) archive.put(hash, buf);
    entries.push({
      slot: s.slot,
      use: s.use ?? null,
      ref,
      title: r.title,
      kind: r.kind,
      provider: r.provider,
      providerId: r.providerId,
      landingUrl: r.landingUrl,
      retrieval: { method: r.retrieval.method, url: r.retrieval.url },
      author: live.author,
      licence: {
        id: live.licence.id,
        url: live.licence.url,
        attribution: live.licence.attribution,
        checkedAt: now.toISOString(),
        providerRevision: live.fingerprint?.providerTimestamp ?? live.fingerprint?.sha1 ?? null,
      },
      reviewState: r.state,
      sha256: hash,
      bytes: buf.length,
      ext: extensionOf(r),
      mime: r.tech?.mime ?? null,
      durationSec: r.tech?.durationSec ?? null,
      retrievedAt: now.toISOString(),
    });
  }
  return {
    lock: {
      odysseusLock: 2,
      production: spec.production,
      createdAt: now.toISOString(),
      draft,
      archived: !draft,
      entries,
    },
    warnings,
    pins,
  };
}

/** Record first pins in the index so later locks of the same version must match. */
export function applyPins(records, pins) {
  return records.map((r) => {
    const pin = pins.find((p) => p.id === r.id && p.version === r.version);
    return pin ? { ...r, fingerprint: { ...(r.fingerprint || {}), sha256: pin.sha256 } } : r;
  });
}

export function checkLock(l) {
  if (l?.odysseusLock !== 2) throw Error('not an Odysseus v2 lock (odysseusLock must be 2)');
  checkSpec({ production: l.production, slots: l.entries });
  for (const e of l.entries) {
    if (!/^[0-9a-f]{64}$/.test(e.sha256 || '')) throw Error(`${e.slot}: missing sha256`);
    if (!Number.isInteger(e.bytes)) throw Error(`${e.slot}: missing bytes`);
  }
  return l;
}
