import { InjectionToken } from '@angular/core';

export interface NavEntry {
  readonly label: string;
  readonly path: string;
}

export const DEFAULT_NAV_ENTRIES: readonly NavEntry[] = [
  { label: 'Accueil', path: '/' },
];

/** Entries listed by the header navigation; override to add pages. */
export const NAV_ENTRIES = new InjectionToken<readonly NavEntry[]>(
  'NAV_ENTRIES',
  { factory: () => DEFAULT_NAV_ENTRIES },
);
