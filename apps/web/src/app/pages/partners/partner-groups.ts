import type { PartnerGroupKey } from '@pumas/shared-contracts';

/** Groups in display order, with the title shown above each one. */
export const PARTNER_GROUP_TITLES: readonly {
  readonly key: PartnerGroupKey;
  readonly title: string;
}[] = [
  { key: 'partners', title: 'Nos partenaires' },
  { key: 'special', title: 'Les mentions spéciales' },
];
