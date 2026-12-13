// Helpers for provider text: strip HTML, decode common entities.
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function plainText(html) {
  if (html == null) return '';
  return String(html)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
      if (e[0] === '#') {
        const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(n) ? String.fromCodePoint(n) : m;
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

/** "12.5" or "01:02:03" or "02:03" -> seconds, else null. */
export function seconds(v) {
  if (v == null || v === '') return null;
  const s = String(v);
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
  const parts = s.split(':').map(Number);
  if (parts.some((p) => !Number.isFinite(p))) return null;
  return parts.reduce((acc, p) => acc * 60 + p, 0);
}

export function attributionLine({ title, author, licenceName, licenceUrl, via, landingUrl }) {
  const by = author ? ` by ${author}` : '';
  const lic = licenceUrl ? `${licenceName} (${licenceUrl})` : licenceName;
  return `"${title}"${by}, ${lic}, via ${via}: ${landingUrl}`;
}
