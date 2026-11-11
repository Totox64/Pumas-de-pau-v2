import { InjectionToken } from '@angular/core';

export interface Partner {
  /** Alt text of the logo; never displayed. */
  readonly name: string;
  readonly url: string;
  /** Path served by the site, under `/brand/partners/`. */
  readonly logo: string;
  /** Intrinsic size of the logo file, in pixels. */
  readonly width: number;
  readonly height: number;
}

export interface PartnerGroup {
  readonly title: string;
  readonly partners: readonly Partner[];
}

// Display order = array order. Logos live in apps/web/public/brand/partners/.
export const DEFAULT_PARTNER_GROUPS: readonly PartnerGroup[] = [
  {
    title: 'Nos partenaires',
    partners: [
      {
        name: 'Ville de Pau',
        url: 'https://www.pau.fr/accueil',
        logo: '/brand/partners/ville-de-pau.png',
        width: 1200,
        height: 543,
      },
      {
        name: 'Département des Pyrénées-Atlantiques',
        url: 'https://www.le64.fr/',
        logo: '/brand/partners/departement-64.svg',
        width: 160,
        height: 160,
      },
      {
        name: 'Office municipal des sports de Pau',
        url: 'https://omspau.jimdofree.com/',
        logo: '/brand/partners/oms-pau.jpg',
        width: 483,
        height: 300,
      },
    ],
  },
  {
    title: 'Les mentions spéciales',
    partners: [
      {
        name: 'Pharmacie Lafayette',
        url: 'https://www.pharmacielafayette.com/enseigne/pharmacies/pau',
        logo: '/brand/partners/pharmacie-lafayette.png',
        width: 225,
        height: 225,
      },
      {
        name: 'Totem',
        url: 'https://www.totem-vision.com',
        logo: '/brand/partners/totem.png',
        width: 500,
        height: 172,
      },
      {
        name: 'Lisa Richard, ostéopathe',
        url: 'https://www.doctolib.fr/osteopathe/gan/lisa-richard-gan',
        logo: '/brand/partners/lisa-richard-osteopathe.png',
        width: 705,
        height: 403,
      },
    ],
  },
];

export const PARTNER_GROUPS = new InjectionToken<readonly PartnerGroup[]>(
  'PARTNER_GROUPS',
  { factory: () => DEFAULT_PARTNER_GROUPS },
);
