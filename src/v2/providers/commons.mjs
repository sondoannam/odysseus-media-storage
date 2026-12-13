// Wikimedia Commons, through the public MediaWiki API. No key needed.
import { identifyLicence } from '../policy.mjs';
import { plainText, seconds, attributionLine } from '../text.mjs';

const API = 'https://commons.wikimedia.org/w/api.php';
const FILETYPE = { audio: 'audio', image: 'bitmap', video: 'video' };
const MEDIATYPE = { AUDIO: 'audio', VIDEO: 'video', BITMAP: 'image', DRAWING: 'image' };
const META_FIELDS = [
  'LicenseShortName', 'LicenseUrl', 'License', 'Artist', 'Attribution',
  'AttributionRequired', 'UsageTerms', 'Categories', 'ObjectName',
];

export const name = 'commons';
export const label = 'Wikimedia Commons';

const IMAGEINFO = {
  prop: 'imageinfo',
  iiprop: 'url|size|mime|mediatype|sha1|timestamp|extmetadata|metadata',
  iiextmetadatafilter: META_FIELDS.join('|'),
  iiextmetadatalanguage: 'en',
};

export function searchUrl(query, { limit = 20, kind = 'audio' } = {}) {
  const p = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    generator: 'search',
    gsrnamespace: '6',
    gsrsearch: `${query} filetype:${FILETYPE[kind] ?? kind}`,
    gsrlimit: String(Math.min(limit, 50)),
    ...IMAGEINFO,
  });
  return `${API}?${p}`;
}

export const recordUrl = (pageid) =>
  `${API}?${new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', pageids: String(pageid), ...IMAGEINFO })}`;

const metaValue = (em, key) => (em?.[key]?.value == null ? '' : String(em[key].value));

export function toRecord(page, { checkedAt }) {
  const ii = page.imageinfo?.[0];
  if (!ii || page.missing) return null;
  const em = ii.extmetadata || {};
  const title = metaValue(em, 'ObjectName') ? plainText(metaValue(em, 'ObjectName'))
    : page.title.replace(/^File:/, '').replace(/\.[^.]+$/, '');
  const artist = plainText(metaValue(em, 'Artist')) || null;
  const licenceUrl = metaValue(em, 'LicenseUrl') || null;
  const shortName = plainText(metaValue(em, 'LicenseShortName'));
  const id = identifyLicence({ url: licenceUrl || '', name: metaValue(em, 'License') })
    ?? identifyLicence({ name: shortName });
  const custom = plainText(metaValue(em, 'Attribution'));
  const attribution = custom
    ? `${custom}, ${shortName}${licenceUrl ? ` (${licenceUrl})` : ''}, via Wikimedia Commons: ${ii.descriptionurl}`
    : attributionLine({ title, author: artist, licenceName: shortName || id || 'unknown licence', licenceUrl, via: 'Wikimedia Commons', landingUrl: ii.descriptionurl });
  const meta = Object.fromEntries((ii.metadata || []).map((m) => [m.name, m.value]));
  return {
    id: `commons:${page.pageid}`,
    provider: name,
    providerId: String(page.pageid),
    kind: MEDIATYPE[ii.mediatype] ?? 'image',
    title,
    landingUrl: ii.descriptionurl,
    retrieval: { method: 'direct', url: ii.url },
    author: { name: artist },
    licence: {
      id,
      url: licenceUrl,
      attribution,
      checkedAt,
      evidence: {
        source: 'Commons file page metadata (extmetadata)',
        LicenseShortName: shortName || null,
        License: metaValue(em, 'License') || null,
        AttributionRequired: metaValue(em, 'AttributionRequired') || null,
      },
    },
    tech: { mime: ii.mime, bytes: ii.size, durationSec: seconds(meta.length) },
    fingerprint: { sha1: ii.sha1, providerTimestamp: ii.timestamp },
    providerTags: metaValue(em, 'Categories').split('|').map((s) => s.trim()).filter(Boolean),
  };
}

export async function search(client, query, { limit = 20, kind = 'audio', now = new Date() } = {}) {
  const body = await client.getJson(searchUrl(query, { limit, kind }));
  const pages = body?.query?.pages ?? [];
  const checkedAt = now.toISOString();
  return pages
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .map((p) => toRecord(p, { checkedAt }))
    .filter((r) => r && r.kind === kind);
}

/** Current state of one file, or null if Commons no longer has it. */
export async function fetchRecord(client, providerId, { now = new Date() } = {}) {
  const body = await client.getJson(recordUrl(providerId));
  const page = (body?.query?.pages ?? []).find((p) => String(p.pageid) === String(providerId));
  return page ? toRecord(page, { checkedAt: now.toISOString() }) : null;
}
