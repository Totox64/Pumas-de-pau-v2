import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { STEPS } from './installation.steps';

/**
 * Static guardrail (same spirit as `pwa-manifest.spec.ts`): every referenced
 * illustration really exists under `apps/club/public/`, served as-is by Pages
 * (DT-009) and cached by the SW (DT-014).
 */
const publicDir = join(__dirname, '../../../../public');

describe('Étapes d’installation — contenu et illustrations', () => {
  it('propose 4 étapes par OS', () => {
    expect(STEPS.android).toHaveLength(4);
    expect(STEPS.ios).toHaveLength(4);
  });

  it('chaque étape a un titre, un texte et un alt non vides', () => {
    for (const step of [...STEPS.android, ...STEPS.ios]) {
      expect(step.title.trim()).not.toBe('');
      expect(step.text.trim()).not.toBe('');
      expect(step.alt.trim()).not.toBe('');
    }
  });

  it('chaque illustration référencée existe sur disque (chemin absolu /installation/…)', () => {
    for (const step of [...STEPS.android, ...STEPS.ios]) {
      expect(step.image.startsWith('/installation/')).toBe(true);
      expect(
        existsSync(join(publicDir, step.image)),
        `${step.image} manquante`,
      ).toBe(true);
    }
  });
});
