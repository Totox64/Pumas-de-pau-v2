import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ETAPES } from './installation.etapes';

/**
 * Static guardrail (same spirit as `pwa-manifest.spec.ts`): every referenced
 * illustration really exists under `apps/club/public/`, served as-is by Pages
 * (DT-009) and cached by the SW (DT-014).
 */
const publicDir = join(__dirname, '../../../../public');

describe('Étapes d’installation — contenu et illustrations', () => {
  it('propose 4 étapes par OS', () => {
    expect(ETAPES.android).toHaveLength(4);
    expect(ETAPES.ios).toHaveLength(4);
  });

  it('chaque étape a un titre, un texte et un alt non vides', () => {
    for (const etape of [...ETAPES.android, ...ETAPES.ios]) {
      expect(etape.titre.trim()).not.toBe('');
      expect(etape.texte.trim()).not.toBe('');
      expect(etape.alt.trim()).not.toBe('');
    }
  });

  it('chaque illustration référencée existe sur disque (chemin absolu /installation/…)', () => {
    for (const etape of [...ETAPES.android, ...ETAPES.ios]) {
      expect(etape.image.startsWith('/installation/')).toBe(true);
      expect(
        existsSync(join(publicDir, etape.image)),
        `${etape.image} manquante`,
      ).toBe(true);
    }
  });
});
