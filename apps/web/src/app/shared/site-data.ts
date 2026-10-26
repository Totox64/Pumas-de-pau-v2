import { InjectionToken } from '@angular/core';

export interface LogoLink {
  readonly name: string;
  readonly shortName: string;
  readonly url: string;
  readonly logo?: string;
}

export interface SiteData {
  readonly clubName: string;
  /** Undefined means unknown: the matching footer block is hidden. */
  readonly address?: string;
  readonly email?: string;
  readonly facebookUrl?: string;
  readonly instagramUrl?: string;
  readonly federations: readonly LogoLink[];
  readonly partners: readonly LogoLink[];
}

// Address, e-mail and social URLs are intentionally left undefined: they are
// to be provided by the stakeholder, never invented.
export const DEFAULT_SITE_DATA: SiteData = {
  clubName: 'Pumas de Pau',
  address: undefined,
  email: undefined,
  facebookUrl: undefined,
  instagramUrl: undefined,
  federations: [
    {
      name: 'Fédération française de baseball et softball',
      shortName: 'FFBS',
      url: 'https://ffbs.fr',
      logo: '/brand/ffbs.png',
    },
    {
      name: 'Ligue Nouvelle-Aquitaine de baseball',
      shortName: 'LNA',
      url: 'http://lna-baseball.com',
      logo: '/brand/lna.png',
    },
  ],
  partners: [],
};

export const SITE_DATA = new InjectionToken<SiteData>('SITE_DATA', {
  factory: () => DEFAULT_SITE_DATA,
});
