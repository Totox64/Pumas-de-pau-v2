import { DOCUMENT } from '@angular/common';
import { inject, InjectionToken } from '@angular/core';
import { siteUrlFor } from '@pumas/shared-contracts';

/**
 * Showcase URL, derived from the club app hostname (`siteUrlFor`): the club
 * app links to the showcase's privacy policy.
 */
export const SITE_URL = new InjectionToken<string>('SITE_URL', {
  providedIn: 'root',
  factory: () => siteUrlFor(inject(DOCUMENT).location.hostname),
});
