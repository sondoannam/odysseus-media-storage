// Turn a lock into a local packet that Media Factory reads with relative paths:
//   sources/<slot>--<provider>-<providerId>.<ext>
//   source-manifest.json, CREDITS.txt, LICENSE-NOTICES.txt
// Bytes come from the cache, then the archive, then the provider, and must match
// the pinned SHA-256 and size. The packet is written to a scratch folder and
// renamed into place; an existing target is refused.
import { existsSync, mkdirSync, writeFileSync, renameSync, rmSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { checkLock } from './lock.mjs';
import { sha256 } from './store.mjs';
import { json } from './fsutil.mjs';
import { licenceName, needsCredit } from './licence-names.mjs';

const safe = (s) => String(s).replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^[._]+/, '').slice(0, 80);

export const fileName = (e) => `${e.slot}--${e.provider}-${safe(e.providerId.replace(/\.[^./]+$/, ''))}.${e.ext}`;

async function bytesFor(e, { cache, archive, client }) {
  const ok = (buf) => buf && buf.length === e.bytes && sha256(buf) === e.sha256;
  let buf = cache.get(e.sha256);
  if (ok(buf)) return { buf, from: 'cache' };
  buf = archive?.get(e.sha256) ?? null;
  if (ok(buf)) { cache.put(buf); return { buf, from: 'archive' }; }
  if (!client) throw Error(`${e.slot}: not in the cache or the archive, and network fetch is off`);
  buf = await client.getBytes(e.retrieval.url);
  if (!ok(buf)) throw Error(`${e.slot}: ${e.retrieval.url} no longer matches the locked SHA-256; the lock is never re-pinned, so pick a replacement and lock again`);
  cache.put(buf);
  return { buf, from: 'provider' };
}

export function manifest(l, files) {
  return {
    odysseusPacket: 1,
    production: l.production,
    lockCreatedAt: l.createdAt,
    archived: l.archived,
    assets: l.entries.map((e, i) => ({
      slot: e.slot,
      use: e.use,
      file: `sources/${files[i]}`,
      sha256: e.sha256,
      bytes: e.bytes,
      title: e.title,
      author: e.author?.name ?? null,
      upstream: { provider: e.provider, providerId: e.providerId, landingUrl: e.landingUrl, ref: e.ref },
      licence: { id: e.licence.id, name: licenceName(e.licence.id), url: e.licence.url, attribution: e.licence.attribution, creditRequired: needsCredit(e.licence.id) },
      acquisition: { method: `${e.retrieval.method} download, pinned by Odysseus lock`, url: e.retrieval.url, retrievedAt: e.retrievedAt },
    })),
  };
}

export function credits(l) {
  const required = l.entries.filter((e) => needsCredit(e.licence.id));
  const optional = l.entries.filter((e) => !needsCredit(e.licence.id));
  const lines = [`Credits for ${l.production}`, ''];
  if (required.length) {
    lines.push('Required credits (paste into the publication notes):', '');
    for (const e of required) lines.push(`- ${e.licence.attribution}`);
    lines.push('');
  }
  if (optional.length) {
    lines.push('Public domain or CC0 (credit is courteous, not required):', '');
    for (const e of optional) lines.push(`- "${e.title}"${e.author?.name ? ` by ${e.author.name}` : ''}, ${licenceName(e.licence.id)}: ${e.landingUrl}`);
    lines.push('');
  }
  return lines.join('\n');
}

export function notices(l) {
  const byLicence = new Map();
  for (const e of l.entries) {
    if (!byLicence.has(e.licence.id)) byLicence.set(e.licence.id, { url: e.licence.url, slots: [] });
    byLicence.get(e.licence.id).slots.push(e.slot);
  }
  const lines = ['Licence notices', ''];
  for (const [id, { url, slots }] of byLicence) {
    lines.push(`${licenceName(id)}${url ? ` <${url}>` : ''}`, `  used by: ${slots.join(', ')}`, '');
  }
  lines.push('Each file is used as published; trimming, mixing and syncing to picture are the only changes.', '');
  return lines.join('\n');
}

export async function resolve(l, target, { cache, archive = null, client = null }) {
  checkLock(l);
  if (existsSync(target)) throw Error(`${target} already exists; resolve into a new folder`);
  const scratch = join(dirname(target), `.${basename(target)}.${process.pid}.tmp`);
  rmSync(scratch, { recursive: true, force: true });
  mkdirSync(join(scratch, 'sources'), { recursive: true });
  const sources = {};
  try {
    const files = [];
    for (const e of l.entries) {
      const { buf, from } = await bytesFor(e, { cache, archive, client });
      const name = fileName(e);
      writeFileSync(join(scratch, 'sources', name), buf, { flag: 'wx' });
      files.push(name);
      sources[e.slot] = from;
    }
    writeFileSync(join(scratch, 'source-manifest.json'), json(manifest(l, files)), { flag: 'wx' });
    writeFileSync(join(scratch, 'CREDITS.txt'), credits(l), { flag: 'wx' });
    writeFileSync(join(scratch, 'LICENSE-NOTICES.txt'), notices(l), { flag: 'wx' });
    renameSync(scratch, target);
  } catch (err) {
    rmSync(scratch, { recursive: true, force: true });
    throw err;
  }
  return { target, sources };
}
