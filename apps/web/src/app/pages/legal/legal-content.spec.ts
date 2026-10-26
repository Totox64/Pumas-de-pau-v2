import { DEFAULT_SITE_DATA } from '../../shared/site-data';
import { CLUB_EMAIL, clubEmailSegment, LegalDocument } from './legal-content';
import { LEGAL_NOTICE } from './legal-notice.content';
import { PRIVACY_POLICY } from './privacy-policy.content';

function flatText(doc: LegalDocument): string {
  return doc.sections
    .flatMap((s) =>
      s.blocks.flatMap((b) =>
        b.kind === 'list'
          ? b.items
          : b.segments.map((g) => (typeof g === 'string' ? g : g.placeholder)),
      ),
    )
    .join(' ');
}

function placeholders(doc: LegalDocument): string[] {
  return doc.sections.flatMap((s) =>
    s.blocks.flatMap((b) =>
      b.kind === 'paragraph'
        ? b.segments.flatMap((g) =>
            typeof g === 'string' ? [] : [g.placeholder],
          )
        : [],
    ),
  );
}

describe('contenus légaux', () => {
  it('les deux documents ont des ids de section uniques et non vides', () => {
    for (const doc of [LEGAL_NOTICE, PRIVACY_POLICY]) {
      const ids = doc.sections.map((s) => s.id);
      expect(ids.every((id) => id.length > 0)).toBe(true);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('les mentions légales portent les placeholders nom officiel, adresse du siège, numéro, e-mail du club, nom et qualité', () => {
    expect(placeholders(LEGAL_NOTICE)).toEqual(
      expect.arrayContaining([
        'nom officiel',
        'adresse du siège',
        'numéro',
        'e-mail du club',
        'nom et qualité',
      ]),
    );
  });

  it('la politique de confidentialité couvre vitrine et espace club et renvoie à la CNIL', () => {
    const text = flatText(PRIVACY_POLICY);
    expect(text).toContain('espace club');
    expect(text).toContain('CNIL');
  });

  it('l’e-mail du club vient des données du site : connu, il s’affiche en clair ; inconnu, il devient un placeholder', () => {
    expect(clubEmailSegment('contact@pumasdepau.fr')).toBe(
      'contact@pumasdepau.fr',
    );
    expect(clubEmailSegment(undefined)).toEqual({
      placeholder: 'e-mail du club',
    });
  });

  it('les deux documents utilisent le même e-mail que le pied de page', () => {
    expect(CLUB_EMAIL).toEqual(clubEmailSegment(DEFAULT_SITE_DATA.email));
    for (const doc of [LEGAL_NOTICE, PRIVACY_POLICY]) {
      const segments = doc.sections.flatMap((s) =>
        s.blocks.flatMap((b) => (b.kind === 'paragraph' ? b.segments : [])),
      );
      expect(segments).toContain(CLUB_EMAIL);
      const inlined = segments.filter(
        (g) =>
          g !== CLUB_EMAIL &&
          typeof g !== 'string' &&
          g.placeholder === 'e-mail du club',
      );
      expect(inlined).toEqual([]);
    }
  });
});
