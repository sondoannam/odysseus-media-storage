// Human-readable names for licence ids, used in credits.
export function licenceName(id) {
  if (!id) return 'unknown licence';
  if (id.startsWith('CC0-')) return `CC0 ${id.slice(4)}`;
  if (id === 'LicenseRef-PDM-1.0') return 'Public Domain Mark 1.0';
  if (id === 'LicenseRef-PD-USGov') return 'Public domain (US government work)';
  if (id === 'LicenseRef-PD') return 'Public domain';
  const m = /^CC-([A-Z-]+)-(\d\.\d)$/.exec(id);
  if (m) return `CC ${m[1]} ${m[2]}`;
  return id;
}

export const needsCredit = (id) => /^CC-BY/.test(id || '');
