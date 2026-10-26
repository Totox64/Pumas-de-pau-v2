import { CONFIDENTIALITE } from './confidentialite.content';
import { LegalDocument } from './legal-content';
import { MENTIONS_LEGALES } from './mentions-legales.content';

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
    for (const doc of [MENTIONS_LEGALES, CONFIDENTIALITE]) {
      const ids = doc.sections.map((s) => s.id);
      expect(ids.every((id) => id.length > 0)).toBe(true);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('les mentions légales portent les placeholders nom officiel, adresse du siège, numéro, e-mail du club, nom et qualité', () => {
    expect(placeholders(MENTIONS_LEGALES)).toEqual(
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
    const text = flatText(CONFIDENTIALITE);
    expect(text).toContain('espace club');
    expect(text).toContain('CNIL');
  });
});
