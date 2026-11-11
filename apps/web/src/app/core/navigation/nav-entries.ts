import { InjectionToken } from '@angular/core';

export interface NavEntry {
  readonly label: string;
  readonly path: string;
}

export const DEFAULT_NAV_ENTRIES: readonly NavEntry[] = [
  { label: 'Accueil', path: '/' },
  { label: 'Calendrier', path: '/calendrier' },
  { label: 'Inscription', path: '/inscription' },
  { label: 'Boutique', path: '/boutique' },
  { label: 'Partenaires', path: '/partenaires' },
];

/** Header navigation entries; pages are added to `DEFAULT_NAV_ENTRIES`. */
export const NAV_ENTRIES = new InjectionToken<readonly NavEntry[]>(
  'NAV_ENTRIES',
  { factory: () => DEFAULT_NAV_ENTRIES },
);
