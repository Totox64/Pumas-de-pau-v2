/**
 * Shop contract (`GET /shop`, DT-057): the club's most recent open HelloAsso
 * online shop, relayed by the Worker to accounts holding any role (DF-018).
 * URL check: `isHelloAssoUrl` (`helloasso.ts`).
 */

export interface OpenShop {
  readonly title: string;
  /** Shop page on helloasso.com. */
  readonly url: string;
  /** Iframe source. */
  readonly widgetUrl: string;
  /** End of sales, ISO 8601 UTC, from `saleEndDate` only. */
  readonly salesEndAt?: string;
}

export type ShopDto =
  | { readonly status: 'open'; readonly shop: OpenShop }
  | { readonly status: 'closed' };

export const SHOP_ERROR_CODES = {
  NOT_CONFIGURED: 'SHOP_NOT_CONFIGURED',
  UPSTREAM_UNAVAILABLE: 'SHOP_UPSTREAM_UNAVAILABLE',
} as const;
