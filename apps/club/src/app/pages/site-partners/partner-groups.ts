import type { PartnerGroupKey } from '@pumas/shared-contracts';

/**
 * The two fixed groups, in the order of the site's partners page (DF-019).
 * Keep in sync with apps/web/src/app/pages/partners/partner-groups.ts.
 */
export const PARTNER_GROUP_TITLES: readonly {
  readonly key: PartnerGroupKey;
  readonly title: string;
}[] = [
  { key: 'partners', title: 'Nos partenaires' },
  { key: 'special', title: 'Les mentions spéciales' },
];
