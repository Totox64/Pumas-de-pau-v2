import {
  isPartnerGroupKey,
  normalizePartnerName,
  normalizePartnerUrl,
  partnerLogoExtensionOf,
} from './partners';

describe('partners', () => {
  it('normalizePartnerUrl n’admet que http et https', () => {
    expect(normalizePartnerUrl(' https://www.pau.fr/accueil ')).toBe(
      'https://www.pau.fr/accueil',
    );
    expect(normalizePartnerUrl('http://exemple.fr')).toBe('http://exemple.fr');
    for (const bad of [
      'www.pau.fr',
      'javascript:alert(1)',
      'data:text/html,x',
      'ftp://x.fr',
      '',
      `https://x.fr/${'a'.repeat(500)}`,
    ])
      expect(normalizePartnerUrl(bad)).toBeNull();
  });

  it('partnerLogoExtensionOf, normalizePartnerName, isPartnerGroupKey', () => {
    expect(partnerLogoExtensionOf('Logo.SVG')).toBe('svg');
    expect(partnerLogoExtensionOf('logo.gif')).toBeNull();
    expect(normalizePartnerName('  Totem ')).toBe('Totem');
    expect(normalizePartnerName('x'.repeat(101))).toBeNull();
    expect(normalizePartnerName('Pharmacie  Lafayette')).toBe(
      'Pharmacie  Lafayette',
    );
    for (const bad of ['To\ttem', 'To\ntem', 'To\u0000tem', 'To\u007ftem'])
      expect(normalizePartnerName(bad)).toBeNull();
    expect(isPartnerGroupKey('special')).toBe(true);
    expect(isPartnerGroupKey('gold')).toBe(false);
  });
});
