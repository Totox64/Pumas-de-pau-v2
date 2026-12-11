import { InjectionToken } from '@angular/core';

export interface LogoLink {
  readonly name: string;
  readonly shortName: string;
  readonly url: string;
  readonly logo?: string;
}

export interface SiteData {
  readonly clubName: string;
  /** Public origin of the showcase, without trailing slash (canonical URLs). */
  readonly siteUrl: string;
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
}

// Club contact values provided by the stakeholder; never invent one.
export const DEFAULT_SITE_DATA: SiteData = {
  clubName: 'Pumas de Pau',
  siteUrl: 'https://pumasdepau.com',
  disciplines: 'Club de baseball et softball · Pumas de Pau',
  address: '17 Av. du Corps Franc Pommiès, 64320 Bizanos',
  mapUrl: 'https://maps.app.goo.gl/12z4pRJTXuaKeHjb8',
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
};

export const SITE_DATA = new InjectionToken<SiteData>('SITE_DATA', {
  factory: () => DEFAULT_SITE_DATA,
});
