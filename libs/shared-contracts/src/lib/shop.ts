/**
 * Shop contract (`GET /public/shop`, DT-056): the club's most recent open
 * HelloAsso online shop, relayed by the Worker. Public endpoint: the content
 * is what the club itself publishes. URL check: `isHelloAssoUrl`
 * (`helloasso.ts`).
 */

export interface PublicShop {
  readonly title: string;
  /** Shop page on helloasso.com. */
  readonly url: string;
  /** Iframe source. */
  readonly widgetUrl: string;
  /** End of sales, ISO 8601 UTC, from `saleEndDate` only. */
  readonly salesEndAt?: string;
}

export type PublicShopDto =
  | { readonly status: 'open'; readonly shop: PublicShop }
  | { readonly status: 'closed' };

export const SHOP_ERROR_CODES = {
  NOT_CONFIGURED: 'SHOP_NOT_CONFIGURED',
  UPSTREAM_UNAVAILABLE: 'SHOP_UPSTREAM_UNAVAILABLE',
} as const;
