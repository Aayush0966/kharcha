// Generated from banks/*.json by scripts/banks.mjs. Do not edit; run: npm run banks
import type { InstitutionProfile } from './profiles';

export const SUPPORTED: readonly InstitutionProfile[] = [
  { id: 'esewa', name: 'eSewa', kind: 'wallet', aliases: ['esewa', 'e-sewa', 'e sewa'], senderIds: [] },
  { id: 'gibl', name: 'Global IME Bank', kind: 'bank', aliases: ['global ime', 'glbbn', 'glbb'], senderIds: ['GBIME_ALERT'] },
  { id: 'khalti', name: 'Khalti', kind: 'wallet', aliases: ['khalti'], senderIds: [] },
  { id: 'laxmi-sunrise', name: 'Laxmi Sunrise Bank', kind: 'bank', aliases: ['laxmi sunrise', 'lxbln', 'lxbl'], senderIds: ['LAXMI'] },
];
