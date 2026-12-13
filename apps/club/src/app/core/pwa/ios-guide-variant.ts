import { DOCUMENT } from '@angular/common';
import { InjectionToken, inject } from '@angular/core';
import type { Plateforme } from './plateforme';

/**
 * Safari layout shown by step 1 of the iPhone guide (DT-037): `'27'` (page
 * menu button left of the address), `'26'` (⋯ button of the bottom bar),
 * `'18'` (Share button of the bottom bar, Safari 18 and earlier).
 */
export type IosGuideVariant = '27' | '26' | '18';

/** Browser User-Agent, injectable so tests can supply their own. */
export const USER_AGENT = new InjectionToken<string>('USER_AGENT', {
  providedIn: 'root',
  factory: () => inject(DOCUMENT).defaultView?.navigator.userAgent ?? '',
});

/**
 * Picks the iPhone guide variant from the Safari major version
 * (`Version/<n>`): the iOS version announced by the User-Agent is frozen
 * since Safari 26, so it cannot tell layouts apart. Outside iOS, or without a
 * readable `Version/` (Chrome, Firefox or an in-app browser on iOS), the most
 * recent variant is shown. Display heuristic only, never an authorisation
 * decision (DT-006).
 */
export function detectIosGuideVariant(
  platform: Plateforme,
  userAgent: string,
): IosGuideVariant {
  if (platform !== 'ios') {
    return '27';
  }
  const match = /Version\/(\d+)/.exec(userAgent);
  if (!match) {
    return '27';
  }
  const major = Number.parseInt(match[1], 10);
  if (major >= 27) {
    return '27';
  }
  return major === 26 ? '26' : '18';
}
