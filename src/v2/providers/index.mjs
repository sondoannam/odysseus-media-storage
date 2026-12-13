import * as commons from './commons.mjs';
import * as archiveOrg from './archive-org.mjs';

export const providers = { [commons.name]: commons, [archiveOrg.name]: archiveOrg };

export function provider(name) {
  const p = providers[name];
  if (!p) throw Error(`unknown provider ${name}; phase 1 has ${Object.keys(providers).join(', ')}`);
  return p;
}
