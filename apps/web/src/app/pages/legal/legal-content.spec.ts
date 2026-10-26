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

  it('les mentions légales identifient l’association, son siège, son SIREN, son RNA et le directeur de la publication', () => {
    expect(placeholders(LEGAL_NOTICE)).toEqual([]);
    const text = flatText(LEGAL_NOTICE);
    expect(text).toContain('Les Pumas Pau Baseball et Softball Club');
    expect(text).toContain('2 avenue Rhin et Danube, 64000 Pau');
    expect(text).toContain('SIREN : 420 121 832');
    expect(text).toContain('RNA : W643004737');
    expect(text).toContain('Cyril CLAUSURE, président du club');
  });

  it('la politique de confidentialité nomme le responsable ; seules les durées de conservation restent à compléter', () => {
    expect(flatText(PRIVACY_POLICY)).toContain(
      'Les Pumas Pau Baseball et Softball Club',
    );
    expect(placeholders(PRIVACY_POLICY)).toEqual([
      'durées par catégorie de données',
    ]);
  });

  it('les deux documents renvoient à l’e-mail du club des données du site, jamais en dur', () => {
    for (const doc of [LEGAL_NOTICE, PRIVACY_POLICY]) {
      expect(segments(doc)).toContainEqual({ ref: 'clubEmail' });
      expect(placeholders(doc)).not.toContain('e-mail du club');
    }
  });

  it('la politique de confidentialité signale la messagerie du club hébergée par Gmail, hors UE', () => {
    const text = flatText(PRIVACY_POLICY);
    expect(text).toContain('trois exceptions');
    expect(text).toContain('Gmail (Google)');
    expect(text).toContain("hors de l'Union européenne");
  });

  it('la politique de confidentialité couvre vitrine et espace club et renvoie à la CNIL', () => {
    const text = flatText(PRIVACY_POLICY);
    expect(text).toContain('espace club');
    expect(text).toContain('CNIL');
  });
});
