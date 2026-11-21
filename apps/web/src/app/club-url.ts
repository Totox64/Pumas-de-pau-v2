import { DOCUMENT } from '@angular/common';
import { inject, InjectionToken } from '@angular/core';

/**
 * Hostname the showcase is served from (overridable in tests), from which
 * `clubUrlFor` (`@pumas/shared-contracts`) derives the club app URL.
 */
export const HOSTNAME = new InjectionToken<string>('HOSTNAME', {
  factory: () => inject(DOCUMENT).location.hostname,
});
