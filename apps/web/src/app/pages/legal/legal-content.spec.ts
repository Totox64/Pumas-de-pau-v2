import { LegalDocument, Segment } from './legal-content';
import { LEGAL_NOTICE } from './legal-notice.content';
import { PRIVACY_POLICY } from './privacy-policy.content';

function segments(doc: LegalDocument): Segment[] {
  return doc.sections.flatMap((s) =>
    s.blocks.flatMap((b) => (b.kind === 'paragraph' ? b.segments : [])),
  );
}

function flatText(doc: LegalDocument): string {
  return doc.sections
    .flatMap((s) =>
      s.blocks.flatMap((b) =>
        b.kind === 'list'
          ? b.items
          : b.segments.filter((g) => typeof g === 'string'),
      ),
    )
    .join(' ');
}

function placeholders(doc: LegalDocument): string[] {
  return segments(doc).flatMap((g) =>
    typeof g !== 'string' && 'placeholder' in g ? [g.placeholder] : [],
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

  it('les mentions légales portent les placeholders nom officiel, adresse du siège, numéro, nom et qualité', () => {
    expect(placeholders(LEGAL_NOTICE)).toEqual(
      expect.arrayContaining([
        'nom officiel',
        'adresse du siège',
        'numéro',
        'nom et qualité',
      ]),
    );
  });

  it('les deux documents renvoient à l’e-mail du club des données du site, jamais en dur', () => {
    for (const doc of [LEGAL_NOTICE, PRIVACY_POLICY]) {
      expect(segments(doc)).toContainEqual({ ref: 'clubEmail' });
      expect(placeholders(doc)).not.toContain('e-mail du club');
    }
  });

  it('la politique de confidentialité couvre vitrine et espace club et renvoie à la CNIL', () => {
    const text = flatText(PRIVACY_POLICY);
    expect(text).toContain('espace club');
    expect(text).toContain('CNIL');
  });
});
