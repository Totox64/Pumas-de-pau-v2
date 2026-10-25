import { DOCUMENT } from '@angular/common';
import { inject, InjectionToken } from '@angular/core';

/** Anchor label of the site hostnames (dev.pumasdepau.x, pumasdepau.com). */
export const SITE_LABEL = 'pumasdepau';
/** Subdomain label of the club app, inserted right before `SITE_LABEL`. */
export const CLUB_SUBDOMAIN = 'club';
export const LOCAL_CLUB_URL = 'http://localhost:4200';

/** Hostname the showcase is served from (overridable in tests). */
export const HOSTNAME = new InjectionToken<string>('HOSTNAME', {
  factory: () => inject(DOCUMENT).location.hostname,
});

/**
 * Derives the club app URL from the showcase hostname, so a single build
 * serves dev, staging and prod: the club subdomain is inserted right before
 * the `pumasdepau` label (dev.pumasdepau.x -> dev.club.pumasdepau.x,
 * pumasdepau.com -> club.pumasdepau.com). Without that label (localhost,
 * pages.dev preview), fall back to the club dev server.
 * Terraform enforces the same rule on `club_hostname`
 * (`expected_club_hostname` in infra/terraform/locals.tf): change both together.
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
