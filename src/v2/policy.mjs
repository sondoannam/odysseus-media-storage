// Licence identification and the allow-list check.
import { readFileSync } from 'node:fs';

export function loadPolicy(path = 'policy/licences.json') {
  return JSON.parse(readFileSync(path, 'utf8'));
}

const CC_URL = /creativecommons\.org\/(licenses|publicdomain)\/([a-z-]+)\/(\d\.\d)/i;

/**
 * Turn a licence URL or a provider's short name into an SPDX-style id.
 * Returns null when the licence cannot be identified.
 */
export function identifyLicence({ url = '', name = '' } = {}) {
  const m = CC_URL.exec(url);
  if (m) {
    const [, family, code, version] = m;
    if (family === 'publicdomain' && code === 'zero') return `CC0-${version}`;
    if (family === 'publicdomain' && code === 'mark') return `LicenseRef-PDM-${version}`;
    if (family === 'licenses') return `CC-${code.toUpperCase()}-${version}`;
  }
  const n = name.trim().toLowerCase().replace(/[\s_]+/g, '-');
  if (!n) return null;
  if (n === 'cc0' || n === 'cc-zero' || n === 'cc0-1.0') return 'CC0-1.0';
  if (n === 'pdm' || n === 'public-domain-mark') return 'LicenseRef-PDM-1.0';
  if (n === 'pd-usgov' || n.startsWith('pd-usgov-')) return 'LicenseRef-PD-USGov';
  if (n === 'pd' || n === 'public-domain' || n.startsWith('pd-')) return 'LicenseRef-PD';
  const cc = /^cc-(by(?:-nc)?(?:-sa|-nd)?)-(\d\.\d)/.exec(n);
  if (cc) return `CC-${cc[1].toUpperCase()}-${cc[2]}`;
  return null;
}

/**
 * Check one index record against the policy.
 * Returns { ok, reasons: string[], warnings: string[] }.
 */
export function checkLicence(record, policy) {
  const reasons = [];
  const warnings = [];
  const id = record?.licence?.id;
  const rule = id && policy.allow[id];
  if (!id) {
    reasons.push(policy.blockedReasons.unknown);
  } else if (!rule) {
    for (const part of ['SA', 'NC', 'ND']) {
      if (id.split('-').includes(part)) reasons.push(policy.blockedReasons[part]);
    }
    if (!reasons.length) reasons.push(`licence ${id} is not on the allow-list`);
  } else {
    if (rule.attribution === 'required') {
      if (!record.author?.name) reasons.push(`${id} needs an author for the credit line`);
      if (!record.licence.attribution) reasons.push(`${id} needs an attribution line`);
    }
    // Public-domain marks on Commons often carry no URL; the landing page is the evidence.
    if (!record.licence.url && !id.startsWith('LicenseRef-PD')) reasons.push(`${id} has no licence URL`);
    if (rule.warning) warnings.push(rule.warning);
  }
  if (!record?.landingUrl) reasons.push('no landing page URL');
  return { ok: reasons.length === 0, reasons, warnings };
}
