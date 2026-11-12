import type { PartnerGroupKey } from '@pumas/shared-contracts';

/**
 * Groups in display order, with the title shown above each one.
 * Keep in sync with apps/club/src/app/pages/site-partners/partner-groups.ts.
 */
export const PARTNER_GROUP_TITLES: readonly {
  readonly key: PartnerGroupKey;
  readonly title: string;
}[] = [
  { key: 'partners', title: 'Nos partenaires' },
  { key: 'special', title: 'Les mentions spéciales' },
];
