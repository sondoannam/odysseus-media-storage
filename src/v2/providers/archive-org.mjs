// Internet Archive, through advancedsearch and the item metadata API. No key needed.
// The licence is what the uploader declared on the item, so the evidence says so.
import { identifyLicence } from '../policy.mjs';
import { licenceName } from '../licence-names.mjs';
import { seconds, attributionLine } from '../text.mjs';

export const name = 'archive-org';
export const label = 'Internet Archive';

const MEDIATYPE = { audio: 'audio', video: 'movies', image: 'image' };
const EXT = {
  audio: /\.(mp3|wav|flac|ogg|oga|aiff?|m4a|opus)$/i,
  video: /\.(mp4|mov|mkv|webm|ogv|avi)$/i,
  image: /\.(jpe?g|png|tiff?|webp|gif)$/i,
};
const MAX_FILES_PER_ITEM = 20;

export function searchUrl(query, { limit = 20, kind = 'audio' } = {}) {
  const q = `(${query}) AND mediatype:(${MEDIATYPE[kind] ?? kind}) AND licenseurl:*`;
  const p = new URLSearchParams({ q, rows: String(Math.min(limit, 100)), page: '1', output: 'json' });
  for (const f of ['identifier', 'title', 'creator', 'licenseurl']) p.append('fl[]', f);
  return `https://archive.org/advancedsearch.php?${p}`;
}

export const metadataUrl = (identifier) => `https://archive.org/metadata/${encodeURIComponent(identifier)}`;

export const downloadUrl = (identifier, file) =>
  `https://archive.org/download/${encodeURIComponent(identifier)}/${file.split('/').map(encodeURIComponent).join('/')}`;

const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

export function toRecords(item, { kind = 'audio', checkedAt }) {
  const md = item.metadata || {};
  const identifier = md.identifier;
  if (!identifier) return [];
  const licenceUrl = list(md.licenseurl)[0] || null;
  const id = licenceUrl ? identifyLicence({ url: licenceUrl }) : null;
  const author = list(md.creator).join(', ') || null;
  const itemTitle = list(md.title)[0] || identifier;
  const landingUrl = `https://archive.org/details/${encodeURIComponent(identifier)}`;
  const providerTags = list(md.subject).flatMap((s) => String(s).split(';')).map((s) => s.trim()).filter(Boolean);
  const files = (item.files || [])
    .filter((f) => f.source === 'original' && EXT[kind]?.test(f.name))
    .slice(0, MAX_FILES_PER_ITEM);
  return files.map((f) => {
    const fileTitle = f.title || f.name.replace(/^.*\//, '').replace(/\.[^.]+$/, '');
    const title = files.length > 1 ? `${itemTitle}: ${fileTitle}` : itemTitle;
    return {
      id: `${name}:${identifier}/${f.name}`,
      provider: name,
      providerId: `${identifier}/${f.name}`,
      kind,
      title,
      landingUrl,
      retrieval: { method: 'direct', url: downloadUrl(identifier, f.name) },
      author: { name: author },
      licence: {
        id,
        url: licenceUrl,
        attribution: attributionLine({ title, author, licenceName: licenceName(id), licenceUrl, via: label, landingUrl }),
        checkedAt,
        evidence: { source: 'Internet Archive item metadata (licenseurl, declared by the uploader)', licenseurl: licenceUrl },
      },
      tech: { format: f.format ?? null, bytes: f.size ? Number(f.size) : null, durationSec: seconds(f.length) },
      fingerprint: { sha1: f.sha1 ?? null, md5: f.md5 ?? null },
      providerTags: [itemTitle, ...providerTags],
    };
  });
}

export async function search(client, query, { limit = 20, kind = 'audio', now = new Date() } = {}) {
  const body = await client.getJson(searchUrl(query, { limit, kind }));
  const docs = body?.response?.docs ?? [];
  const checkedAt = now.toISOString();
  const out = [];
  for (const doc of docs) {
    const item = await client.getJson(metadataUrl(doc.identifier));
    out.push(...toRecords(item, { kind, checkedAt }));
  }
  return out;
}

/** Current state of one file ("identifier/path"), or null if the item no longer lists it. */
export async function fetchRecord(client, providerId, { kind = 'audio', now = new Date() } = {}) {
  const identifier = providerId.slice(0, providerId.indexOf('/'));
  if (!identifier) throw Error(`bad Internet Archive id ${providerId}`);
  const item = await client.getJson(metadataUrl(identifier));
  return toRecords(item, { kind, checkedAt: now.toISOString() }).find((r) => r.providerId === providerId) ?? null;
}
