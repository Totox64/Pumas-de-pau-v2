import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { IosGuideVariant } from '../../core/pwa/ios-guide-variant';
import { STEPS, stepsFor } from './installation.steps';

/**
 * Static guardrail (same spirit as `pwa-manifest.spec.ts`): every referenced
 * illustration really exists under `apps/club/public/`, served as-is by Pages
 * (DT-009) and cached by the SW (DT-014).
 */
const publicDir = join(__dirname, '../../../../public');

const VARIANTS: readonly IosGuideVariant[] = ['27', '26', '18'];
const ALL_STEPS = [
  ...STEPS.android,
  ...VARIANTS.flatMap((variant) => STEPS.ios[variant]),
];

const ALSO_VISIBLE =
  ' Si le carré avec une flèche vers le haut est déjà visible dans la barre, touchez-le directement.';

describe('Étapes d’installation — contenu et illustrations', () => {
  it('propose 4 étapes pour Android et pour chaque variante iOS', () => {
    expect(STEPS.android).toHaveLength(4);
    for (const variant of VARIANTS) {
      expect(STEPS.ios[variant]).toHaveLength(4);
    }
  });

  it('chaque étape a un titre, un texte et un alt non vides', () => {
    for (const step of ALL_STEPS) {
      expect(step.title.trim()).not.toBe('');
      expect(step.text.trim()).not.toBe('');
      expect(step.alt.trim()).not.toBe('');
    }
  });

  it('chaque illustration référencée existe sur disque (chemin absolu /installation/…)', () => {
    for (const step of ALL_STEPS) {
      expect(step.image.startsWith('/installation/')).toBe(true);
      expect(
        existsSync(join(publicDir, step.image)),
        `${step.image} manquante`,
      ).toBe(true);
    }
  });

  it('le guide Android garde ses quatre illustrations', () => {
    expect(STEPS.android.map((step) => step.image)).toEqual([
      '/installation/android-1-menu.svg',
      '/installation/android-2-ajouter.svg',
      '/installation/android-3-installer.svg',
      '/installation/android-4-accueil.svg',
    ]);
  });

  it('seule l’étape 1 diffère entre variantes iOS, titrée « Touchez Partager »', () => {
    for (const variant of VARIANTS) {
      expect(STEPS.ios[variant].slice(1)).toEqual(STEPS.ios['18'].slice(1));
      expect(STEPS.ios[variant][0].title).toBe('Touchez Partager');
    }
  });

  it('étape 1 de la variante 27 : icône Menu de la page dans la barre d’adresse', () => {
    expect(STEPS.ios['27'][0]).toEqual({
      title: 'Touchez Partager',
      text: `Dans la barre d’adresse, en bas de Safari, touchez l’icône à gauche du nom du site, puis « Partager ».${ALSO_VISIBLE}`,
      image: '/installation/ios-1-safari-27.svg',
      alt: 'Page du club dans Safari, bouton Menu de la page dans la barre d’adresse surligné',
    });
  });

  it('étape 1 de la variante 26 : bouton ⋯ de la barre du bas', () => {
    expect(STEPS.ios['26'][0]).toEqual({
      title: 'Touchez Partager',
      text: `Touchez ⋯ dans la barre du bas de Safari, puis « Partager ».${ALSO_VISIBLE}`,
      image: '/installation/ios-1-safari-26.svg',
      alt: 'Page du club dans Safari, bouton ⋯ de la barre du bas surligné',
    });
  });

  it('étape 1 de la variante 18 et avant : inchangée', () => {
    expect(STEPS.ios['18'][0]).toEqual({
      title: 'Touchez Partager',
      text: 'Le carré avec une flèche vers le haut, dans la barre du bas de Safari.',
      image: '/installation/ios-1-partager.svg',
      alt: 'Page du club dans Safari, bouton Partager de la barre du bas surligné',
    });
  });

  it('stepsFor : Android ignore la variante, iOS suit la variante', () => {
    expect(stepsFor('android', '26')).toBe(STEPS.android);
    expect(stepsFor('ios', '26')).toBe(STEPS.ios['26']);
  });
});
