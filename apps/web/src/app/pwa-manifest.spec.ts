import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Garde-fou du manifest PWA (DT-009 : application installable, icônes).
 *
 * Régression corrigée : toutes les icônes étaient déclarées
 * `"purpose": "maskable any"`. Or les PNG sont des logos quasi plein-cadre
 * (blason ~70 % du canvas). Une icône `maskable` impose que TOUT le contenu
 * tienne dans la zone de sécurité centrale (cercle de 80 %). Résultat :
 * Android/Chrome zoome sur cette zone puis applique son masque adaptatif →
 * le blason était agrandi et rogné, donc « décentré » sur mobile.
 *
 * Contrat désormais garanti :
 *   - AUCUNE icône ne combine `maskable any` sur la même image (une image ne
 *     peut pas être optimale pour les deux usages à la fois) ;
 *   - il existe au moins une icône plein-cadre `purpose: "any"` ;
 *   - il existe des icônes `purpose: "maskable"` DÉDIÉES (logo réduit dans la
 *     zone de sécurité) aux tailles recommandées 192 et 512 ;
 *   - tous les fichiers `src` référencés existent réellement sur disque.
 */

const webRoot = join(__dirname, '../..'); // apps/web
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
    // Sans analyse d'image, on ne peut pas prouver que le crest tient dans la
    // zone de sécurité ; on verrouille au moins que l'entrée `maskable` ne
    // pointe pas (ou ne recopie pas) l'icône plein-cadre `any` de même taille —
    // ce qui réintroduirait exactement le rognage corrigé.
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
      if (!anyTwin) continue; // narrowing TS ; l'assertion ci-dessus a déjà fait échouer le test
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
