import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { appRoutes } from './app.routes';
import { DEFAULT_SITE_DATA } from './shared/site-data';

/**
 * Tags of index.html read by robots that do not run JavaScript (DT-071):
 * home description, link preview (Open Graph) and the club card (JSON-LD),
 * kept identical to SITE_DATA.
 */

const head = new DOMParser().parseFromString(
  readFileSync(join(__dirname, '../index.html'), 'utf-8'),
  'text/html',
).head;
const homeDescription = appRoutes[0].data?.['description'];
const { siteUrl } = DEFAULT_SITE_DATA;
const shareImage = `${siteUrl}/theme/logo/icon-512.png`;

function metaContent(selector: string): string | null {
  return head.querySelector(selector)?.getAttribute('content') ?? null;
}

function og(property: string): string | null {
  return metaContent(`meta[property="og:${property}"]`);
}

describe('Balises de partage et fiche du club (index.html)', () => {
  it('la description en dur est celle de l’accueil', () => {
    expect(homeDescription).toEqual(expect.any(String));
    expect(metaContent('meta[name="description"]')).toBe(homeDescription);
  });

  it('aperçu de partage commun à tout le site', () => {
    expect(og('type')).toBe('website');
    expect(og('site_name')).toBe(DEFAULT_SITE_DATA.clubName);
    expect(og('title')).toBe(DEFAULT_SITE_DATA.clubName);
    expect(og('description')).toBe(homeDescription);
    // No og:url: index.html is served for every page, a fixed URL would
    // collapse every share onto the home page.
    expect(og('url')).toBeNull();
    expect(og('image')).toBe(shareImage);
    expect(og('locale')).toBe('fr_FR');
  });

  it('l’image de partage existe dans le thème', () => {
    expect(
      existsSync(
        join(
          __dirname,
          '../../../../libs/theme/assets/theme/logo/icon-512.png',
        ),
      ),
    ).toBe(true);
  });

  it('la fiche du club reprend SITE_DATA', () => {
    const scripts = head.querySelectorAll('script[type="application/ld+json"]');
    expect(scripts).toHaveLength(1);
    const club = JSON.parse(scripts[0].textContent ?? '');
    expect(club).toMatchObject({
      '@context': 'https://schema.org',
      '@type': 'SportsClub',
      name: DEFAULT_SITE_DATA.clubName,
      url: `${siteUrl}/`,
      logo: shareImage,
      email: DEFAULT_SITE_DATA.email,
      sport: ['Baseball', 'Softball'],
      sameAs: [DEFAULT_SITE_DATA.facebookUrl, DEFAULT_SITE_DATA.instagramUrl],
      address: { '@type': 'PostalAddress', addressCountry: 'FR' },
    });
    const { streetAddress, postalCode, addressLocality } = club.address;
    expect(`${streetAddress}, ${postalCode} ${addressLocality}`).toBe(
      DEFAULT_SITE_DATA.address,
    );
  });
});
