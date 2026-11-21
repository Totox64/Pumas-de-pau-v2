/**
 * Showcase and club app addresses, derived from each other's hostname so a
 * single build serves dev, staging and prod. Terraform enforces the same rule
 * on `club_hostname` (`expected_club_hostname` in infra/terraform/locals.tf):
 * change both together.
 */

/** Anchor label of the site hostnames (dev.pumasdepau.x, pumasdepau.com). */
export const SITE_LABEL = 'pumasdepau';
/** Subdomain label of the club app, right before `SITE_LABEL`. */
export const CLUB_SUBDOMAIN = 'club';
/** Club dev server, for hosts without the `pumasdepau` label. */
export const LOCAL_CLUB_URL = 'http://localhost:4200';
/** Showcase dev server, for hosts without the `club.pumasdepau` labels. */
export const LOCAL_SITE_URL = 'http://localhost:4201';

/**
 * Club app URL from the showcase hostname: the club subdomain is inserted
 * right before the `pumasdepau` label (dev.pumasdepau.x -> dev.club.pumasdepau.x,
 * pumasdepau.com -> club.pumasdepau.com). Without that label (localhost,
 * pages.dev preview), the club dev server.
 */
export function clubUrlFor(hostname: string): string {
  const labels = hostname.split('.');
  const index = labels.indexOf(SITE_LABEL);
  if (index === -1) {
    return LOCAL_CLUB_URL;
  }
  labels.splice(index, 0, CLUB_SUBDOMAIN);
  return `https://${labels.join('.')}`;
}

/**
 * Showcase URL from the club app hostname, inverse of `clubUrlFor`: the club
 * subdomain right before the `pumasdepau` label is removed
 * (dev.club.pumasdepau.x -> dev.pumasdepau.x). Without that pair of labels,
 * the showcase dev server.
 */
export function siteUrlFor(hostname: string): string {
  const labels = hostname.split('.');
  const index = labels.indexOf(SITE_LABEL);
  if (index < 1 || labels[index - 1] !== CLUB_SUBDOMAIN) {
    return LOCAL_SITE_URL;
  }
  labels.splice(index - 1, 1);
  return `https://${labels.join('.')}`;
}
