import type { Plateforme } from './plateforme';

/** OS targeted by an installation guide (values of `?os=`, DT-037). */
export type Os = Exclude<Plateforme, 'autre'>;

/** Guides available on /installation, preselectable via `?os=`. */
export const OS_GUIDES: readonly Os[] = ['android', 'ios'];

/** Recognised `?os=` value (otherwise platform detection decides). */
export function estOs(value: unknown): value is Os {
  return OS_GUIDES.includes(value as Os);
}

/**
 * App icon (static asset under `apps/club/public/installation/`), shared by
 * /installation ("already installed") and /notifications (iOS).
 */
export const ICONE_APP = '/installation/pumas-icone.svg';
