import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * PWA manifest guardrail (DT-009: installable app, icons).
 *
 * Fixed regression: all icons were declared `"purpose": "maskable any"`.
 * But the PNGs are near full-frame logos (crest ~70 % of the canvas). A
 * `maskable` icon requires ALL the content to fit in the central safe zone
 * (80 % circle). Result: Android/Chrome zooms on that zone then applies its
 * adaptive mask → the crest was enlarged and cropped, hence "off-centre" on
 * mobile.
 *
 * Contract now guaranteed:
 *   - NO icon combines `maskable any` on the same image (one image cannot be
 *     optimal for both uses at once);
 *   - there is at least one full-frame `purpose: "any"` icon;
 *   - there are DEDICATED `purpose: "maskable"` icons (logo shrunk into the
 *     safe zone) at the recommended sizes 192 and 512;
 *   - every referenced `src` file really exists on disk.
 */

const webRoot = join(__dirname, '../..'); // apps/club
const publicDir = join(webRoot, 'public');
const manifestPath = join(publicDir, 'manifest.webmanifest');

interface ManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose?: string;
}

function readManifest(): { icons: ManifestIcon[] } {
  return JSON.parse(readFileSync(manifestPath, 'utf-8'));
}

function purposesOf(icon: ManifestIcon): string[] {
  return (icon.purpose ?? 'any').trim().split(/\s+/);
}

describe('Manifest PWA — icônes maskable/any (DT-009)', () => {
  const { icons } = readManifest();

  it('déclare au moins une icône', () => {
    expect(icons.length).toBeGreaterThan(0);
  });

  it('ne combine jamais `maskable` et `any` sur la même image (anti-rognage)', () => {
    for (const icon of icons) {
      const purposes = purposesOf(icon);
      const combinesBoth =
        purposes.includes('maskable') && purposes.includes('any');
      expect(combinesBoth, `${icon.src} combine maskable+any`).toBe(false);
    }
  });

  it('expose au moins une icône plein-cadre `purpose: "any"`', () => {
    const anyIcons = icons.filter((i) => purposesOf(i).includes('any'));
    expect(anyIcons.length).toBeGreaterThan(0);
  });

  it('expose des icônes `maskable` DÉDIÉES aux tailles recommandées 192 et 512', () => {
    const maskableSizes = icons
      .filter((i) => purposesOf(i).includes('maskable'))
      .map((i) => i.sizes);
    expect(maskableSizes).toContain('192x192');
    expect(maskableSizes).toContain('512x512');
  });

  it('les icônes `maskable` sont des images DÉDIÉES, distinctes des `any` de même taille', () => {
    // Without image analysis we cannot prove the crest fits in the safe
    // zone; we at least lock that the `maskable` entry does not point to (or
    // copy) the full-frame `any` icon of the same size — which would bring
    // back exactly the cropping that was fixed.
    const maskableIcons = icons.filter((i) =>
      purposesOf(i).includes('maskable'),
    );
    for (const maskable of maskableIcons) {
      const anyTwin = icons.find(
        (i) => i.sizes === maskable.sizes && purposesOf(i).includes('any'),
      );
      expect(
        anyTwin,
        `aucune icône any en ${maskable.sizes} à comparer`,
      ).toBeDefined();
      if (!anyTwin) continue; // TS narrowing; the assertion above has already failed the test
      const maskableBytes = readFileSync(join(publicDir, maskable.src));
      const anyBytes = readFileSync(join(publicDir, anyTwin.src));
      expect(
        maskableBytes.equals(anyBytes),
        `${maskable.src} est identique à ${anyTwin.src}`,
      ).toBe(false);
    }
  });

  it('tous les fichiers `src` référencés existent sur disque', () => {
    for (const icon of icons) {
      const filePath = join(publicDir, icon.src);
      expect(existsSync(filePath), `absent: ${icon.src}`).toBe(true);
    }
  });
});
