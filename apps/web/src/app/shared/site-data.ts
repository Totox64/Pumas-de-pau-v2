import { InjectionToken } from '@angular/core';

export interface LogoLink {
  readonly name: string;
  readonly shortName: string;
  readonly url: string;
  readonly logo?: string;
}

export interface SiteData {
  readonly clubName: string;
  /** Identity line shown under the club name. */
  readonly disciplines?: string;
  /** Undefined means unknown: the "Voir sur la carte" link is hidden. */
  readonly mapUrl?: string;
  /** Undefined means unknown: the matching footer block is hidden. */
  readonly address?: string;
  readonly email?: string;
  readonly facebookUrl?: string;
  readonly instagramUrl?: string;
  readonly federations: readonly LogoLink[];
  readonly partners: readonly LogoLink[];
}

// Club contact values provided by the stakeholder; never invent one.
export const DEFAULT_SITE_DATA: SiteData = {
  clubName: 'Pumas de Pau',
  disciplines: 'Club de baseball et softball · Pumas de Pau',
  address: '17 Av. du Corps Franc Pommiès, 64320 Bizanos',
  mapUrl:
    'https://www.google.com/maps/search/?api=1&query=17%20Av.%20du%20Corps%20Franc%20Pommi%C3%A8s%2C%2064320%20Bizanos',
  email: 'paupumas@gmail.com',
  facebookUrl: 'https://www.facebook.com/paupumasbaseballsoftball',
  instagramUrl: 'https://www.instagram.com/pumasdepau',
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
